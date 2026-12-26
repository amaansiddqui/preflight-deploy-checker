// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import Home from "../src/app/page";
import { Navbar } from "../src/app/navbar";

afterEach(cleanup);

test("navigation, mobile menu and calls to action point to the correct routes and sections", () => {
  render(<><Navbar/><Home/></>);
  const toggle = screen.getByRole("button", { name: "Toggle navigation" });
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  for (const link of screen.getAllByRole("link")) {
    const target = link.getAttribute("href")!;
    if (target.includes("#")) expect(document.getElementById(target.split("#")[1])).toBeTruthy();
    if (link.textContent?.includes("Dashboard")) expect(target).toBe("/dashboard");
  }
  fireEvent.keyDown(toggle, { key: "Escape" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Find what breaks your deploy before your deploy does.");
  const flow = screen.getByText(/Scan a public GitHub repository/).closest("section");
  expect(flow?.id).toBe("how-it-works");
  expect(flow?.querySelector("a")?.getAttribute("href")).toBe("/dashboard");
});

test("sample report shows the impact of adding a migration and FAQ expands", () => {
  render(<Home/>);
  expect(screen.getByText(/88 \/ 100 · 3 Pass · 1 Warn/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add sample migration" }));
  expect(screen.getByText(/100 \/ 100 · 4 Pass · 0 Warn/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Reset example" }));
  expect(screen.getByText("No migration SQL found")).toBeTruthy();
  const question = screen.getByText("Can I run Preflight in CI?");
  fireEvent.click(question);
  expect(question.closest("details")?.open).toBe(true);
});
