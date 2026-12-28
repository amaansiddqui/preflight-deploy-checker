// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SessionContext, signIn, type getProviders } from "next-auth/react";
import { AuthForm } from "../src/app/auth-form";
import Dashboard from "../src/app/dashboard/page";
import Home from "../src/app/page";
import { HistoryList } from "../src/app/history/history-list";
import { summarize } from "../src/lib/history";
import { dashboardReport, sample } from "../src/app/dashboard";

type Providers = Partial<NonNullable<Awaited<ReturnType<typeof getProviders>>>>;
const providers = vi.hoisted(() => vi.fn(async (): Promise<Providers | null> => null));
vi.mock("next-auth/react", async importOriginal => ({
  ...await importOriginal<typeof import("next-auth/react")>(),
  getProviders: providers,
  signIn: vi.fn(async () => undefined)
}));

const session = { status: "authenticated" as const, data: { user: { id: "first", name: "Reviewer" }, expires: "2999-01-01T00:00:00Z" }, update: vi.fn() };
const guest = { status: "unauthenticated" as const, data: null, update: vi.fn() };
const click = (name: string, role = "button") => fireEvent.click(screen.getByRole(role, { name }));
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function captureDownload() {
  const create = vi.fn((_blob: Blob) => "blob:summary");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = vi.fn();
  });
  const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  return async () => {
    expect(anchor).toHaveBeenCalledOnce();
    const blob = create.mock.calls[0][0];
    expect(blob.type).toBe("application/json");
    return new Promise<unknown>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(JSON.parse(String(reader.result)));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
  };
}

test.each([guest, session])("$status visitors have direct dashboard and history links", identity => {
  const view = render(<SessionContext.Provider value={identity}><Home/></SessionContext.Provider>);
  const header = within(screen.getByRole("banner"));
  expect(header.getByRole("link", { name: "Open Dashboard" }).getAttribute("href")).toBe("/dashboard");
  view.rerender(<SessionContext.Provider value={identity}><Dashboard/></SessionContext.Provider>);
  const navigation = within(screen.getByRole("navigation", { name: "Dashboard navigation" }));
  expect(navigation.getByRole("link", { name: "History" }).getAttribute("href")).toBe("/history");
  expect(screen.getByText("No inputs")).toBeTruthy();
});

test.each([
  ["/history", "/history"],
  ["https://example.org/not-local", "/dashboard"],
  ["//example.org/history", "/dashboard"]
])("sign-in callback %s returns only to an allowed page", async (callback, destination) => {
  window.history.replaceState(null, "", "/login?callbackUrl=" + encodeURIComponent(callback));
  vi.mocked(signIn).mockResolvedValueOnce({ ok: false, error: "CredentialsSignin", code: undefined, url: null, status: 401 });
  render(<AuthForm/>);
  expect(screen.getByRole("link", { name: "Register" }).getAttribute("href"))
    .toBe(destination === "/history" ? "/register?callbackUrl=/history" : "/register");
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "test@example.org" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: crypto.randomUUID() } });
  click("Sign In");
  await screen.findByRole("alert");
  expect(vi.mocked(signIn).mock.calls[0][1]?.redirectTo).toBe(destination);
});

test("inline validation blocks invalid registration and Google is hidden by default", async () => {
  render(<AuthForm register/>);
  click("Register");
  expect(screen.getByRole("alert").textContent).toMatch(/name/);
  expect(screen.queryByText("Continue with Google")).toBeNull();
  expect(signIn).not.toHaveBeenCalled();
});

test("configured Google sign-in is offered alongside credentials", async () => {
  window.history.replaceState(null, "", "/register?callbackUrl=/history");
  providers.mockResolvedValueOnce({ google: { id: "google", type: "oidc", name: "Google",
    signinUrl: "/signin/google", callbackUrl: "/callback/google", redirectTo: "/dashboard" } });
  render(<AuthForm register/>);
  expect(await screen.findByText("Continue with Google")).toBeTruthy();
  const links = screen.getAllByRole("link", { name: "Sign In" });
  expect(links.map(link => link.getAttribute("href"))).toEqual(["/login?callbackUrl=/history", "/login?callbackUrl=/history"]);
  click("Continue with Google");
  expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/history" });
});

test("guests keep their inputs and saving sends only the sanitized summary after login", async () => {
  const fetcher = vi.fn(async (_url: string, _request: RequestInit) => Response.json({}, { status: 201 }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SessionContext.Provider value={guest}><Dashboard/></SessionContext.Provider>);
  click("Load Broken Preset");
  click("Results View", "tab");
  click("Save to History");
  expect(screen.getByText("Sign in").getAttribute("target")).toBe("_blank");
  expect(fetcher).not.toHaveBeenCalled();
  view.rerender(<SessionContext.Provider value={session}><Dashboard/></SessionContext.Provider>);
  click("Save to History");
  expect(await screen.findByText(/Saved to/)).toBeTruthy();
  const [url, request] = fetcher.mock.calls[0];
  expect(url).toBe("/api/history");
  expect(JSON.parse(String(request.body))).toEqual(summarize(dashboardReport(sample("broken"))));
  expect(request.body).not.toMatch(/SESSION_KEY|suggestion|app.tsx|LEGACY_API_URL|message/);
});

test.each(["Manual Paste", "GitHub"])("%s guests scan, export and copy without any history traffic, then explicitly save after login", async source => {
  const downloaded = captureDownload();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const github = source === "GitHub";
  const code = "process.env.REQUIRED_FOR_TEST";
  const input = { ...sample("clear"), code, example: "UNUSED_FOR_TEST=" };
  const report = { ...dashboardReport(input), ...(github
    ? { repo: "example/review", branch: "feature/check", filesScanned: 2, skippedFiles: 0 } : {}) };
  const fetcher = vi.fn(async (url: string, _options: RequestInit) =>
    url === "/api/scan-repo" ? Response.json(report) : Response.json({}, { status: 201 }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SessionContext.Provider value={guest}><Dashboard/></SessionContext.Provider>);
  if (github) {
    click("Scan GitHub Repo");
    fireEvent.change(screen.getByLabelText(/GitHub Repo URL/), { target: { value: "https://github.com/example/review" } });
    click("Scan Repo");
    expect(await screen.findByText("example/review")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledWith("/api/scan-repo", expect.objectContaining({ credentials: "omit" }));
  } else {
    fireEvent.paste(screen.getByRole("textbox"), { clipboardData: { getData: () => input.example } });
    click("App Code", "tab");
    fireEvent.change(screen.getByLabelText("Choose local file"), { target: { files: [new File([code], "app.tsx")] } });
    expect(await screen.findByText("Missing key: REQUIRED_FOR_TEST")).toBeTruthy();
    click("Results View", "tab");
  }
  expect(screen.getByText("Overall Score").nextElementSibling?.textContent).toMatch(/^0\s*\/ 100/);
  for (const name of ["Pass 0", "Warn 1", "Fail 1"]) expect(screen.getByRole("button", { name })).toBeTruthy();
  click("Copy Markdown Summary");
  await screen.findByText("Markdown copied");
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("0 pass · 1 warn · 1 fail"));
  click("Export JSON Report");
  expect(await downloaded()).toEqual(report);
  click("Save to History");
  expect(screen.getByText("Sign in").getAttribute("href")).toBe("/login?callbackUrl=/dashboard");
  const guestCalls = github ? ["/api/scan-repo"] : [];
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(guestCalls);
  view.rerender(<SessionContext.Provider value={session}><Dashboard/></SessionContext.Provider>);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(guestCalls);
  click("Save to History");
  await screen.findByText(/Saved to/);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([...guestCalls, "/api/history"]);
  const options = fetcher.mock.calls.at(-1)![1];
  expect(options.method).toBe("POST");
  expect(JSON.parse(String(options.body))).toEqual(summarize(report));
  expect(options.body).not.toMatch(/FOR_TEST|app.tsx|message|suggestion|process.env/);
});

test("expired sessions prompt for sign-in without posting, and a 401 prevents repeat saves", async () => {
  const expired = { ...session, data: { ...session.data, expires: "2000-01-01T00:00:00Z" } };
  const fetcher = vi.fn().mockResolvedValue(Response.json({}, { status: 401 }));
  vi.stubGlobal("fetch", fetcher);
  const view = render(<SessionContext.Provider value={expired}><Dashboard/></SessionContext.Provider>);
  click("Load Passing Preset");
  click("Results View", "tab");
  click("Save to History");
  expect(screen.getByText("Sign in")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  view.rerender(<SessionContext.Provider value={session}><Dashboard/></SessionContext.Provider>);
  click("Save to History");
  expect(await screen.findByText("Sign in")).toBeTruthy();
  click("Save to History");
  expect(fetcher).toHaveBeenCalledOnce();
});

test("history expands, downloads the saved JSON and waits for confirmation before deletion", async () => {
  const downloaded = captureDownload();
  const record = { ...summarize(dashboardReport(sample("broken"))), id: "abc", timestamp: new Date().toISOString() };
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json([record])).mockResolvedValueOnce(Response.json({ deleted: true }));
  vi.stubGlobal("fetch", fetcher);
  render(<SessionContext.Provider value={session}><HistoryList owner="first"/></SessionContext.Provider>);
  fireEvent.click(await screen.findByText("View"));
  expect(screen.getByText("Missing declaration").closest("details")?.open).toBe(true);
  click("Download JSON");
  expect(await downloaded()).toEqual(record);
  click("Delete");
  expect(fetcher).toHaveBeenCalledTimes(1);
  click("Confirm delete");
  expect(await screen.findByText(/No saved scans/)).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith("/api/history?id=abc", { method: "DELETE" });
});
