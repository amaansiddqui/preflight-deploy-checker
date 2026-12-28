import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compare } from "bcryptjs";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { summarize } from "../src/lib/history";
import { createStorage, storage } from "../src/lib/storage";
import { GET, POST, DELETE } from "../src/app/api/history/route";
import HistoryPage from "../src/app/history/page";
import { POST as register } from "../src/app/api/register/route";
import { dashboardReport, sample } from "../src/app/dashboard";

const session = vi.hoisted(() => vi.fn());
vi.mock("../src/auth", () => ({ auth: session }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
const directory = await mkdtemp(join(tmpdir(), "preflight-history-"));
const isolated = createStorage(directory);
vi.spyOn(storage, "register").mockImplementation(isolated.register);
vi.spyOn(storage, "account").mockImplementation(isolated.account);
vi.spyOn(storage, "save").mockImplementation(isolated.save);
vi.spyOn(storage, "list").mockImplementation(isolated.list);
vi.spyOn(storage, "remove").mockImplementation(isolated.remove);
afterAll(() => rm(directory, { recursive: true, force: true }));
beforeEach(() => session.mockResolvedValue({ user: { id: "first" } }));

const request = (method: string, body?: unknown, id?: string) => new Request(
  "http://localhost/api/history" + (id ? "?id=" + encodeURIComponent(id) : ""),
  { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
);

test.each([
  { source: "Manual Paste", metadata: {} },
  { source: "GitHub", metadata: { repo: "example/web", branch: "feat/release" } }
])("$source POST saves only allowlisted metadata and isolates reads and deletion by account", async ({ source, metadata }) => {
  const input = {
    ...metadata,
    owner: "second", id: "untrusted", timestamp: "untrusted", score: 100, counts: { pass: 90 },
    source: "untrusted", example: "ONLY_A_MARKER=untrusted", code: "process.env.ONLY_A_MARKER",
    sql: "DROP TABLE untrusted;", manifest: "untrusted", filesScanned: 9, skippedFiles: 3,
    results: [
      { id: "env-missing", category: "build", severity: "fail", file: "untrusted",
        message: "Missing key: ONLY_A_MARKER", suggestion: "untrusted", raw: "untrusted" },
      { id: "migration-scan", severity: "pass", statement: "untrusted" }
    ]
  };
  const safe = summarize(input);
  expect(safe).toEqual({
    score: 50, counts: { pass: 1, warn: 0, fail: 1 }, source, ...metadata,
    results: [{ id: "env-missing", category: "env", severity: "fail" },
      { id: "migration-scan", category: "migration", severity: "pass" }]
  });
  const saved = await POST(request("POST", input));
  expect(saved.status).toBe(201);
  const record = await saved.json();
  expect(record).toEqual({ ...safe, id: expect.any(String), timestamp: expect.any(String) });
  const [folder] = await readdir(join(directory, "history"));
  const bytes = await readFile(join(directory, "history", folder, record.id + ".json"), "utf8");
  expect(bytes).not.toMatch(/untrusted|ONLY_A_MARKER|suggestion|message|statement|file|process\.env/);
  expect(JSON.parse(bytes)).toEqual(record);
  expect(await createStorage(directory).list("first")).toEqual([record]);
  session.mockResolvedValue({ user: { id: "second" } });
  expect(await (await GET(request("GET"))).json()).toEqual([]);
  expect((await DELETE(request("DELETE", undefined, record.id))).status).toBe(404);
  session.mockResolvedValue({ user: { id: "first" } });
  expect(await (await GET(request("GET"))).json()).toEqual([record]);
  expect((await DELETE(request("DELETE", undefined, record.id))).status).toBe(200);
  expect(await storage.list("first")).toEqual([]);
});

test.each([["GET", GET], ["POST", POST], ["DELETE", DELETE]] as const)(
  "unauthenticated %s /api/history returns 401 before accessing storage", async (method, handler) => {
    vi.clearAllMocks();
    for (const identity of [null, { user: {} }, { user: { id: " " } }, { user: { id: "first" }, expires: "2000-01-01T00:00:00Z" }]) {
      session.mockResolvedValue(identity);
      const response = await handler(request(method, method === "POST" ? dashboardReport(sample("passing")) : undefined, randomUUID()));
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toContain("no-store");
    }
    expect(storage.save).not.toHaveBeenCalled();
    expect(storage.list).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

test("history redirects guests to sign in with the original destination and allows a signed-in session", async () => {
  session.mockResolvedValueOnce(null);
  await expect(HistoryPage()).rejects.toThrow("/login?callbackUrl=/history");
  await expect(HistoryPage()).resolves.toBeTruthy();
});

test("repo labels survive sanitizing, arbitrary fields, branches and invented checks do not", async () => {
  const data = { ...dashboardReport(sample("broken")), repo: "example/web", branch: "feat/new" };
  expect(summarize(data)).toMatchObject({ source: "GitHub", repo: data.repo, branch: data.branch, score: 25 });
  for (const bad of [null, {}, { ...data, repo: "example/query?raw" }, { ...data, branch: "invalid=value" },
    { results: [] }, { results: [{ id: "constructor", severity: "pass" }] },
    { results: [{ id: "env-missing", severity: "invalid" }] }, { results: Array(2001).fill(data.results[0]) }]) {
    expect((await POST(request("POST", bad))).status).toBe(400);
  }
  const otherSite = request("POST", data);
  otherSite.headers.set("origin", "https://example.org");
  expect((await POST(otherSite)).status).toBe(400);
  expect(await storage.remove("first", "../accounts")).toBe(false);
});

test("registration normalizes email and persists bcrypt hashes only, rejecting duplicates and invalid fields", async () => {
  const password = randomUUID();
  const input = { name: " Test ", email: "Test@example.org", password, confirmPassword: password };
  for (const change of [{ email: "bad" }, { name: " " }, { password: "x" }, { confirmPassword: "" },
    { password: "ø".repeat(37), confirmPassword: "ø".repeat(37) }]) {
    expect((await register(request("POST", { ...input, ...change }))).status).toBe(400);
  }
  const response = await register(request("POST", input));
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ created: true });
  const account = await storage.account("test@example.org");
  expect(account?.name).toBe("Test");
  expect(JSON.stringify(account).includes(password)).toBe(false);
  expect(await compare(password, account!.passwordHash)).toBe(true);
  expect(await compare(randomUUID(), account!.passwordHash)).toBe(false);
  const duplicate = await register(request("POST", { ...input, email: "test@example.org" }));
  expect(duplicate.status).toBe(409);
  expect(await duplicate.json()).toMatchObject({ reason: "email_already_registered" });
}, 20000);
