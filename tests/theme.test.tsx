// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import Home from "../src/app/page";
import Dashboard from "../src/app/dashboard/page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem("preflight-theme");
  delete document.documentElement.dataset.theme;
});

function headerToggle() {
  const header = within(screen.getByRole("banner"));
  expect(header.getByText("v1.0")).toBeTruthy();
  const toggle = screen.getByRole("button", { name: /Switch to (light|dark) mode/ });
  expect(toggle.parentElement).toBe(header.getByRole("link", { name: "Open Dashboard" }).parentElement);
  return toggle;
}

test("one header toggle shares the selected theme across both routes", () => {
  const home = render(<Home/>);
  fireEvent.click(headerToggle());
  expect(document.documentElement.dataset.theme).toBe("light");
  home.unmount();
  delete document.documentElement.dataset.theme;
  render(<Dashboard/>);
  expect(headerToggle().getAttribute("aria-label")).toBe("Switch to dark mode");
  expect(document.documentElement.dataset.theme).toBe("light");
  fireEvent.click(headerToggle());
  expect(localStorage.getItem("preflight-theme")).toBe("dark");
});

test("theme switching still works when browser storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Blocked"); });
  render(<Home/>);
  fireEvent.click(headerToggle());
  expect(document.documentElement.dataset.theme).toBe("light");
});
