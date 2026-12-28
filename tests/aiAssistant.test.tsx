// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Dashboard from "../src/app/dashboard/page";
import { sample } from "../src/app/dashboard";

const button = (name: string) => screen.getByRole("button", { name });
const select = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const open = () => fireEvent.click(button("Ask AI Assistant"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("manual scans stay local until an explicit request and the env payload contains names only", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const suggestion = "Review usage.\n```dotenv\nSERVICE=\n```";
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ suggestion }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { getData: () => 'SERVICE="marker\nINSIDE=\nmarker"' } });
  expect(screen.getByText("Unused key: SERVICE")).toBeTruthy();
  open();
  expect(screen.getByText(/Secret values are stripped automatically/)).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  const question = screen.getByLabelText("Question for AI");
  fireEvent.change(question, { target: { value: "SERVICE=marker" } });
  fireEvent.click(button("Ask AI"));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.change(question, { target: { value: "Is this required?" } });
  fireEvent.click(button("Ask AI"));
  expect(await screen.findByText("Review usage.")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledOnce();
  const [path, options] = fetcher.mock.calls[0];
  expect(path).toBe("/api/ai-assist");
  expect(options).toMatchObject({ method: "POST", credentials: "omit" });
  expect(JSON.parse(String(options?.body))).toEqual({
    tab: "env", content: "SERVICE", question: "Is this required?",
    findings: [{ id: "env-unused", severity: "warn", line: 1 }]
  });
  fireEvent.click(button("Copy Suggestion"));
  expect(await screen.findByText("Copied")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(suggestion);
  fireEvent.change(screen.getByLabelText(".env.example", { selector: "textarea" }), { target: { value: "OTHER=" } });
  expect(screen.queryByText("Review usage.")).toBeNull();
});

test("shortcuts use the active tab and its checks only, and never appear in GitHub mode", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json({ suggestion: "Suggested edit" }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(button("Load Broken Preset"));
  const preset = sample("broken");
  open();
  for (const [label, tab, text, chip, prefix] of [
    [".env.example", "env", "DATABASE_URL", "Key naming tips", "env-"],
    ["App Code", "code", preset.code, "Runtime safety", "env-"],
    ["Proxy", "proxy", preset.proxy, "Proxy hardening", "proxy-"],
    ["SQL Migration", "sql", preset.sql, "Rollback tips", "migration-"],
    ["package.json", "package", preset.manifest, "Production builds", "package-"]
  ]) {
    select(label);
    fireEvent.click(button(chip));
    expect(await screen.findByText("Suggested edit")).toBeTruthy();
    const body = JSON.parse(String(fetcher.mock.calls.at(-1)?.[1]?.body));
    expect(body.tab).toBe(tab);
    expect(body.content).toContain(text);
    expect(body.question).toContain("production best practices");
    expect(body.findings.length).toBeGreaterThan(0);
    for (const row of body.findings) expect(row.id.startsWith(prefix)).toBe(true);
  }
  fireEvent.click(button("Scan GitHub Repo"));
  expect(screen.queryByRole("button", { name: "Ask AI Assistant" })).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(5);
}, 15000);

test("cancels stale requests and surfaces configuration errors without replacing scanner results", async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => new Promise<Response>(() => {}))
    .mockResolvedValueOnce(Response.json({ error: "Set OPENROUTER_API_KEY in .env.local" }, { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(button("Load Broken Preset"));
  open();
  fireEvent.click(button("Explain issues"));
  expect(button("Asking…").hasAttribute("disabled")).toBe(true);
  select("SQL Migration");
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
  fireEvent.click(button("Suggest fixes"));
  expect((await screen.findByRole("alert")).textContent).toContain(".env.local");
  expect(screen.getByText("UPDATE without WHERE")).toBeTruthy();
  open();
  expect(screen.queryByRole("alert")).toBeNull();
});
