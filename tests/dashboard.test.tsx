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

test("sample presets, filtering, expandable suggestions, theme and reset", () => {
  render(<Dashboard/>);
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
  expect(screen.getByText(/No code ever leaves your browser/)).toBeTruthy();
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
