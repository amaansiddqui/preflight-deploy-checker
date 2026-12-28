// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TiltCard from "../src/components/TiltCard";
import InteractiveBackground from "../src/components/InteractiveBackground";
import Home from "../src/app/page";
import Dashboard from "../src/app/dashboard/page";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function motion(matches = true) {
  const media = Object.assign(new EventTarget(), { matches });
  const query = vi.fn(() => media);
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal("matchMedia", query);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    frames.set(++id, fn);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (key: number) => frames.delete(key));
  return {
    frames, query,
    flush() {
      for (const callback of frames.values()) callback(0);
      frames.clear();
    },
    enable(value: boolean) {
      media.matches = value;
      media.dispatchEvent(new Event("change"));
    }
  };
}

function move(target: Element, x: number, y: number, pointerType = "mouse") {
  fireEvent(target, Object.assign(new MouseEvent("pointermove", {
    bubbles: true, clientX: x, clientY: y
  }), { pointerType }));
}

test("the hero drives tilt and glare from outside the preview, using only the latest pointer position", () => {
  const { frames, flush } = motion();
  render(<Home/>);
  const heading = screen.getByRole("heading", { level: 1 });
  const area = heading.closest("[data-tilt-region]")!;
  const frame = screen.getByRole("figure").parentElement!;
  vi.spyOn(area, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 400, 200));
  move(heading, 100, 100);
  move(heading, 400, 0);
  expect(frames.size).toBe(1);
  flush();
  expect(frame.style.getPropertyValue("--tilt-x")).toBe("3deg");
  expect(frame.style.getPropertyValue("--tilt-y")).toBe("3deg");
  expect(frame.style.getPropertyValue("--sheen-x")).toBe("50%");
  expect(frame.style.getPropertyValue("--sheen-y")).toBe("-50%");
  move(heading, 200, 50);
  fireEvent.pointerLeave(area);
  expect(frames.size).toBe(0);
  expect(frame.hasAttribute("data-tilting")).toBe(false);
  expect(frame.style.getPropertyValue("--tilt-x")).toBe("");
});

test("all four dashboard metrics cap tilt at four degrees and ignore touch input", () => {
  const { frames, flush } = motion();
  const { container } = render(<Dashboard/>);
  const metrics = container.querySelectorAll<HTMLElement>(".metrics .tiltFrame");
  expect(metrics).toHaveLength(4);
  for (const frame of metrics) {
    vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
    move(frame, 0, 100, "touch");
    expect(frames.size).toBe(0);
    move(frame, 0, 100);
    flush();
    expect(frame.style.getPropertyValue("--tilt-x")).toBe("-4deg");
    expect(frame.style.getPropertyValue("--tilt-y")).toBe("-4deg");
    fireEvent.pointerLeave(frame);
  }
  expect(screen.getByText("Live").dataset.active).toBe("true");
});

test("preference changes stop parallax, spotlight and tilt, including pending frames", () => {
  const { frames, flush, enable, query } = motion(false);
  const { container, unmount } = render(<><InteractiveBackground/><TiltCard>Card</TiltCard></>);
  const frame = screen.getByText("Card").parentElement!;
  const background = container.querySelector(".cursorGlow")!.parentElement!;
  vi.spyOn(frame, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
  expect(query).toHaveBeenCalledWith("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  move(frame, 0, 0);
  expect(frames.size).toBe(0);
  enable(true);
  move(frame, 0, 0);
  flush();
  expect(background.style.getPropertyValue("--drift-x")).toBe("-18px");
  expect(background.style.getPropertyValue("--drift-y")).toBe("-14px");
  expect(background.hasAttribute("data-tracking")).toBe(true);
  expect(frame.style.getPropertyValue("--tilt-y")).toBe("-7deg");
  move(frame, 10, 10);
  enable(false);
  expect(frames.size).toBe(0);
  expect(background.hasAttribute("data-tracking")).toBe(false);
  expect(background.style.getPropertyValue("--drift-y")).toBe("");
  expect(frame.hasAttribute("data-tilting")).toBe(false);
  enable(true);
  move(frame, 30, 40);
  unmount();
  move(document.documentElement, 40, 50);
  expect(frames.size).toBe(0);
});
