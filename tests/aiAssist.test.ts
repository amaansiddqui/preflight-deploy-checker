import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "../src/app/api/ai-assist/route";
import { prepareAssist } from "../src/lib/ai-assist";

const fetcher = vi.fn<typeof fetch>();
const key = randomUUID();
const sql = { tab: "sql", content: "DELETE FROM orders;" };
const completion = () => Response.json({ choices: [{ message: { content: "  Review the affected rows.  " } }] });

function post(input: unknown, signal?: AbortSignal) {
  return POST(new Request("http://localhost/api/ai-assist", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal
  }));
}

beforeEach(() => {
  vi.stubEnv("OPENROUTER_API_KEY", key);
  vi.stubEnv("OPENROUTER_MODEL", "");
  vi.stubGlobal("fetch", fetcher.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("env strips multiline values, comments and raw finding data before building the OpenRouter prompt", async () => {
  const payload = {
    tab: "env",
    content: '# marker-comment\nexport DATABASE_URL="marker-one\nNESTED=marker-two\nend"\r\nCACHE=marker-three # note\nEMPTY=\nCACHE=',
    findings: [
      { id: "env-unused", line: 5, severity: "warn", message: "marker-message", suggestion: "marker-fix", file: "marker-file" },
      { id: "migration-delete", severity: "fail" }, { id: "marker-rule", severity: "fail" }
    ],
    question: "Which keys should I review?", raw: "marker-field"
  };
  const expected = {
    tab: "env", content: "DATABASE_URL\nCACHE\nEMPTY", findings: [{ id: "env-unused", severity: "warn", line: 5 }],
    question: payload.question
  };
  expect(prepareAssist(payload)).toEqual({ data: expected });
  expect(prepareAssist(expected)).toEqual({ data: expected });
  fetcher.mockResolvedValueOnce(completion());
  const response = await post(payload);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ suggestion: "Review the affected rows." });
  expect(fetcher).toHaveBeenCalledOnce();
  const [url, options] = fetcher.mock.calls[0];
  expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(options).toMatchObject({ method: "POST", cache: "no-store", redirect: "error", credentials: "omit" });
  expect(new Headers(options?.headers).get("Authorization") === "Bearer " + key).toBe(true);
  const body = String(options?.body);
  expect(body.includes(key)).toBe(false);
  expect(body).not.toMatch(/marker-|NESTED|migration-delete/);
  const prompt = JSON.parse(body);
  expect(prompt.model).toBe("openai/gpt-4.1-mini");
  expect(prompt.messages[0].content).toContain("Junior Deployment Assistant");
  expect(JSON.parse(prompt.messages[1].content)).toEqual(expected);
});

test("missing API key returns a 503 configuration hint without any network requests", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", undefined);
  const response = await post(sql);
  expect(response.status).toBe(503);
  expect((await response.json()).error).toMatch(/OPENROUTER_API_KEY.*\.env\.local/);
  expect(fetcher).not.toHaveBeenCalled();
});

test.each([
  ["code", "const token = process.env.API_TOKEN;"],
  ["proxy", "proxy_pass http://localhost:8080;"],
  ["sql", sql.content],
  ["package", '{"scripts":{"test":"vitest run"}}']
])("reviews %s with the configured model and optional question", async (tab, content) => {
  vi.stubEnv("OPENROUTER_MODEL", "example/reviewer");
  fetcher.mockResolvedValueOnce(completion());
  expect((await post({ tab, content })).status).toBe(200);
  const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(body.model).toBe("example/reviewer");
  expect(JSON.parse(body.messages[1].content)).toEqual({ tab, content, findings: [], question: "" });
});

test("malformed, oversized or credential-like requests fail before any upstream call", async () => {
  for (const input of [null, {}, { ...sql, tab: "constructor" }, { tab: "env", content: "# comment" },
    { ...sql, question: 1 }, { ...sql, findings: {} }, { ...sql, content: 1 },
    { ...sql, question: "What about FOO=marker?" }, { tab: "code", content: "export SERVICE=marker" },
    { tab: "proxy", content: "proxy_set_header Authorization 'Bearer marker';" },
    { tab: "package", content: '{"apiKey":"marker"}' }]) {
    expect((await post(input)).status).toBe(400);
  }
  expect((await post({ ...sql, content: "x".repeat(12001) })).status).toBe(413);
  expect((await post({ ...sql, question: "x".repeat(1001) })).status).toBe(413);
  expect(fetcher).not.toHaveBeenCalled();
});

test.each([400, 401, 402, 403, 404, 429, 500])("maps upstream HTTP %i without reflecting its body", async status => {
  fetcher.mockResolvedValueOnce(new Response("marker-body", { status }));
  const response = await post(sql);
  expect(response.status).toBe(status === 429 ? 429 : 502);
  const { error } = await response.json();
  expect(error).not.toContain("marker-body");
  if (status === 429) expect(error).toMatch(/rate limit/i);
});

test("handles embedded errors, missing completions, network failures and cancellation", async () => {
  fetcher.mockResolvedValueOnce(Response.json({ error: { code: 429, message: "marker" } }))
    .mockResolvedValueOnce(Response.json({ choices: [] }))
    .mockRejectedValueOnce(new Error("marker-network"))
    .mockRejectedValueOnce(new Error("marker-abort"));
  for (const status of [429, 502, 502, 504]) {
    const response = await post(sql, status === 504 ? AbortSignal.abort() : undefined);
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("marker");
  }
});
