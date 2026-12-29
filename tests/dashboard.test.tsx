// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readLocal } from "../src/app/dashboard/files";
import { readiness } from "../src/app/score";
import Dashboard from "../src/app/dashboard/page";
import { dashboardReport, sample, sanitizeExample } from "../src/app/dashboard";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tab = (name: string) => screen.getByRole("tab", { name });

test("the privacy lock explains manual scans and switches to the server notice for GitHub", () => {
  render(<Dashboard/>);
  const lock = screen.getByLabelText("Scan privacy");
  const details = lock.closest("details");
  expect(details?.open).toBe(false);
  fireEvent.click(lock);
  expect(details?.open).toBe(true);
  expect(details?.textContent).toContain("Optional AI requests use OpenRouter");
  fireEvent.click(button("Scan GitHub Repo"));
  expect(screen.queryByLabelText("Scan privacy")).toBeNull();
  expect(screen.getByText("Public GitHub · Server scan")).toBeTruthy();
  fireEvent.click(button("Paste Configs"));
  expect(screen.getByLabelText("Scan privacy").closest("details")?.open).toBe(false);
});

test("sample presets, filtering, expandable suggestions, theme and reset", () => {
  render(<Dashboard/>);
  expect(screen.getByText("No inputs")).toBeTruthy();
  expect(screen.getByRole("textbox").textContent).toBe("");
  expect(button("All 0")).toBeTruthy();
  fireEvent.click(button("Load Broken Preset"));
  expect(screen.getByText("Blocked")).toBeTruthy();
  fireEvent.click(button(/^Warn /));
  expect(screen.queryByText(/Missing key/)).toBeNull();
  expect(screen.getByText(".env.example:7")).toBeTruthy();
  fireEvent.click(button(/^Fail /));
  const finding = screen.getByText(/Missing key/);
  fireEvent.click(finding);
  expect(finding.closest("details")?.open).toBe(true);
  expect(screen.getByText(/Add SESSION_KEY=/)).toBeTruthy();
  fireEvent.click(button(/^Pass /));
  expect(screen.getByText("Package configuration ready")).toBeTruthy();
  fireEvent.click(button("Load Passing Preset"));
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(button("All 4").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(button("Switch to light mode"));
  expect(button("Switch to dark mode")).toBeTruthy();
  fireEvent.click(button("Clear"));
  expect(screen.getByText("No inputs")).toBeTruthy();
  expect(button("Export JSON Report").hasAttribute("disabled")).toBe(true);
  fireEvent.click(button("Load Broken Preset"));
  expect(screen.getByText("Blocked")).toBeTruthy();
  expect(screen.getByText(/Scans run locally · Optional AI requests use OpenRouter/)).toBeTruthy();
});

test("edits and keyboard tab changes immediately update the report", () => {
  render(<Dashboard/>);
  fireEvent.click(button("Load Passing Preset"));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8080" } });
  expect(screen.getByText(/differs from PORT 8080/)).toBeTruthy();
  fireEvent.keyDown(tab(".env.example"), { key: "ArrowRight" });
  expect(screen.getByRole("textbox", { name: "App Code" })).toBeTruthy();
  fireEvent.click(tab("Proxy"));
  expect(screen.getByRole("textbox", { name: "Proxy" })).toBeTruthy();
  fireEvent.click(tab("SQL Migration"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "DROP TABLE t;" } });
  expect(screen.getByText("DROP TABLE")).toBeTruthy();
  fireEvent.click(tab("package.json"));
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByText("Missing dependency lockfile")).toBeTruthy();
  fireEvent.click(tab(".env.example"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: 'KEY="first\nsecond\nFAKE=\nend"\nNEXT=after' } });
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("KEY=\n\n\n\nNEXT=");
  expect(sanitizeExample("UNFINISHED")).toBe("UNFINISHED");
});

test("copies the full report and downloads JSON even when filtered", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const createObjectURL = vi.fn((_blob: Blob) => "blob:report");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(<Dashboard/>);
  fireEvent.click(button("Load Broken Preset"));
  fireEvent.click(button(/^Pass /));
  fireEvent.click(button("Copy Markdown Summary"));
  expect(await screen.findByText("Markdown copied")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("UPDATE without WHERE"));
  fireEvent.click(button("Export JSON Report"));
  expect(click).toHaveBeenCalledOnce();
  const blob = createObjectURL.mock.calls[0][0] as Blob;
  expect(blob.type).toBe("application/json");
  const reader = new FileReader();
  const data = new Promise(resolve => { reader.onload = () => resolve(JSON.parse(String(reader.result))); });
  reader.readAsText(blob);
  expect(await data).toEqual(dashboardReport(sample("broken")));
  writeText.mockRejectedValueOnce(new Error());
  fireEvent.click(button("Copy Markdown Summary"));
  expect(await screen.findByText(/Clipboard unavailable/)).toBeTruthy();
});


test("results mode hides inputs, preserves edits and shows a score per category", () => {
  render(<Dashboard/>);
  expect(screen.getByRole("link", { name: "Back to Home" }).getAttribute("href")).toBe("/");
  fireEvent.click(button("Load Passing Preset"));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "8080" } });
  fireEvent.click(tab("Results View"));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText(/differs from PORT 8080/)).toBeTruthy();
  expect(screen.getByText("75")).toBeTruthy();
  fireEvent.keyDown(tab("Results View"), { key: "ArrowLeft" });
  expect((screen.getByRole("spinbutton") as HTMLInputElement).value).toBe("8080");
  expect(readiness(dashboardReport(sample("broken")))).toBe(25);
  expect(readiness(dashboardReport(sample("passing")))).toBe(100);
});

const fileOf = (name: string, value: string) =>
  Object.assign(new File([value], name), { text: vi.fn(async () => value) });

test("upload strips multiline example values, blocks live env files before reading and clears errors", async () => {
  render(<Dashboard/>);
  const picker = screen.getByLabelText("Choose local file");
  const live = fileOf(".env", "");
  fireEvent.change(picker, { target: { files: [live] } });
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(live.text).not.toHaveBeenCalled();
  const example = fileOf(".env.example", 'ID="one\nTWO=\nthree"\nKEY=example-marker');
  fireEvent.change(picker, { target: { files: [example] } });
  expect(await screen.findByText(/Unused key: ID/)).toBeTruthy();
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("ID=\n\n\nKEY=");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("an unfinished file read cannot undo Clear", async () => {
  render(<Dashboard/>);
  const example = fileOf(".env.example", "OLD=");
  fireEvent.change(screen.getByLabelText("Choose local file"), { target: { files: [example] } });
  fireEvent.click(button("Clear"));
  await Promise.resolve();
  expect(await screen.findByText("No inputs")).toBeTruthy();
});

test.each([["proxy","nginx.conf"], ["code","app.tsx"], ["sql","2026.sql"], ["manifest","package.json"]] as const)(
  "accepts a local %s file and rejects live env variants", async (tab, filename) => {
    expect(await readLocal(tab, fileOf(filename, "sample"))).toBe("sample");
    const blocked = fileOf(".env.local." + filename, "");
    await expect(readLocal(tab, blocked)).rejects.toThrow();
    expect(blocked.text).not.toHaveBeenCalled();
  });

test("rejects oversized, mismatched and binary inputs", async () => {
  await expect(readLocal("sql", fileOf("bad.sql", " ".repeat(1024 * 1024 + 1)))).rejects.toThrow();
  await expect(readLocal("sql", fileOf("bad.js", ""))).rejects.toThrow();
  await expect(readLocal("sql", fileOf("bad.sql", "\0"))).rejects.toThrow();
});

test("GitHub source sends only scan options, reuses results and preserves pasted code", async () => {
  const data = { ...dashboardReport(sample("passing")), repo: "example/web", branch: "trunk",
    filesScanned: 8, skippedFiles: 2 };
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => data });
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(tab("App Code"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "const localOnly = 42;" } });
  fireEvent.click(button("Scan GitHub Repo"));
  expect(button("Export JSON Report").hasAttribute("disabled")).toBe(true);
  const repoUrl = "https://github.com/example/web";
  fireEvent.change(screen.getByLabelText(/GitHub Repo URL/), { target: { value: repoUrl } });
  fireEvent.click(button("Scan Repo"));
  expect(button("Scanning…").matches(":disabled")).toBe(true);
  expect(await screen.findByText("example/web")).toBeTruthy();
  expect(screen.getByText("trunk")).toBeTruthy();
  expect(screen.getByText("8 files inspected")).toBeTruthy();
  expect(screen.getByText(/2 eligible files skipped/)).toBeTruthy();
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith("/api/scan-repo", expect.objectContaining({
    method: "POST", body: JSON.stringify({ repoUrl, port: 3000 })
  }));
  expect(button("Export JSON Report").hasAttribute("disabled")).toBe(false);
  fireEvent.click(button("Copy Markdown Summary"));
  expect(await screen.findByText("Markdown copied")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("example/web"));
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("4 pass"));
  fireEvent.change(screen.getByLabelText(/Expected Port/), { target: { value: "4000" } });
  expect(screen.queryByText("example/web")).toBeNull();
  fireEvent.click(button("Paste Configs"));
  expect(screen.getByDisplayValue("const localOnly = 42;")).toBeTruthy();
});

test("invalid URLs stay local and GitHub and network errors appear inline", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Repository not found" }) })
    .mockRejectedValueOnce(new Error("internal details"));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(button("Scan GitHub Repo"));
  const url = screen.getByLabelText(/GitHub Repo URL/);
  fireEvent.change(url, { target: { value: "https://other.test/foo/bar" } });
  fireEvent.click(button("Scan Repo"));
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  const repoUrl = "https://github.com/example/web";
  fireEvent.change(url, { target: { value: repoUrl } });
  fireEvent.change(screen.getByLabelText(/Branch/), { target: { value: "feature/UI" } });
  fireEvent.change(screen.getByLabelText(/Expected Port/), { target: { value: "8080" } });
  fireEvent.click(button("Scan Repo"));
  expect(await screen.findByText("Repository not found")).toBeTruthy();
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ repoUrl, branch: "feature/UI", port: 8080 });
  fireEvent.click(button("Scan Repo"));
  expect(await screen.findByText(/Could not reach the scanner/)).toBeTruthy();
  expect(screen.queryByText("internal details")).toBeNull();
});

test("switching back to paste mode cancels an in-flight remote request", () => {
  const fetcher = vi.fn(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(button("Scan GitHub Repo"));
  fireEvent.change(screen.getByLabelText(/GitHub Repo URL/), { target: { value: "https://github.com/example/web" } });
  fireEvent.click(button("Scan Repo"));
  fireEvent.click(button("Paste Configs"));
  expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(screen.getByText("No inputs")).toBeTruthy();
});

test.each([
  [".env.example", ".env.template", "STANDALONE=", "Unused key: STANDALONE", "Warn 1"],
  ["App Code", "server.ts", "process.env.ON_DEMAND;", "Missing key: ON_DEMAND", "Fail 1"],
  ["Proxy", "apache.conf", "ProxyPass / http://localhost:9011/", "Proxy port 9011 differs from PORT 3000", "Fail 1"],
  ["SQL Migration", "012.sql", "DELETE FROM orders;", "DELETE without WHERE", "Fail 1"],
  ["package.json", "package.json", "{", "Missing or malformed package.json", "Fail 1"]
])("edits and real File uploads independently scan %s", async (label, filename, text, message, count) => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard/>);
  fireEvent.click(tab(label));
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.change(editor, { target: { value: text } });
  expect(screen.getByText(message)).toBeTruthy();
  expect(screen.getByText("1/4 categories checked")).toBeTruthy();
  expect(button(count)).toBeTruthy();
  expect(button("Export JSON Report").hasAttribute("disabled")).toBe(false);
  fireEvent.change(editor, { target: { value: "   " } });
  expect(screen.getByText("No inputs")).toBeTruthy();
  expect(screen.queryByText(message)).toBeNull();
  fireEvent.change(screen.getByLabelText("Choose local file"), { target: { files: [new File([text], filename)] } });
  expect(await screen.findByText(message)).toBeTruthy();
  expect(editor.value).toBe(text);
  expect(fetcher).not.toHaveBeenCalled();
});

test("pasted names combine with code and SQL, with no credit or findings for absent tabs", () => {
  render(<Dashboard/>);
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  fireEvent.paste(editor, { clipboardData: { getData: () => 'export SHIPMENT="first\nIGNORE=\nlast"' } });
  expect(editor.value).toBe("SHIPMENT=\n\n");
  expect(button("All 1")).toBeTruthy();
  expect(screen.getByText("50")).toBeTruthy();
  fireEvent.click(tab("App Code"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "process.env.SHIPMENT" } });
  expect(screen.getByText("All referenced keys declared")).toBeTruthy();
  expect(screen.getByText("100")).toBeTruthy();
  expect(button("Pass 1")).toBeTruthy();
  fireEvent.click(tab("SQL Migration"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "TRUNCATE orders; DROP TABLE legacy;" } });
  expect(screen.getByText("2/4 categories checked")).toBeTruthy();
  expect(screen.getByText("50")).toBeTruthy();
  expect(button("All 3")).toBeTruthy();
  expect(button("Fail 2")).toBeTruthy();
  expect(button("Warn 0")).toBeTruthy();
  expect(readiness(dashboardReport(sample("clear")))).toBeNull();
});

test("a failed rescan never exposes manual findings or a stale repository report", async () => {
  const data = { ...dashboardReport(sample("passing")), repo: "org/app", branch: "main", filesScanned: 5, skippedFiles: 0 };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json({ error: "GitHub rate limit reached." }, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ ...data, counts: { ...data.counts, fail: 1 } }))
    .mockResolvedValueOnce(new Response("unavailable", { status: 502 })));
  render(<Dashboard/>);
  fireEvent.click(button("Load Broken Preset"));
  fireEvent.click(button("Scan GitHub Repo"));
  fireEvent.change(screen.getByLabelText(/GitHub Repo URL/), { target: { value: "https://github.com/org/app" } });
  fireEvent.click(button("Scan Repo"));
  expect(await screen.findByText("Ready")).toBeTruthy();
  for (const message of [/rate limit/, /incomplete report/, /HTTP 502/]) {
    fireEvent.click(button("Scan Repo"));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText("Overall Score")).toBeNull();
    expect(screen.queryByText("Findings")).toBeNull();
    expect(button("Export JSON Report").hasAttribute("disabled")).toBe(true);
  }
});
