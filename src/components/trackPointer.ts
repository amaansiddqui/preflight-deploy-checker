// Coalesce pointer events into one DOM update per frame, without React state.
export function trackPointer(
  area: HTMLElement,
  draw: (x: number, y: number) => void,
  reset: () => void
) {
  if (!window.matchMedia) return;
  const media = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let frame: number | undefined;
  let x = 0, y = 0;

  function clear() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    reset();
  }

  function move(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    x = event.clientX;
    y = event.clientY;
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      draw(x, y);
    });
  }

  function detach() {
    area.removeEventListener("pointermove", move);
    area.removeEventListener("pointerleave", clear);
    area.removeEventListener("pointercancel", clear);
    window.removeEventListener("blur", clear);
    clear();
  }

  function sync() {
    if (!media.matches) return detach();
    area.addEventListener("pointermove", move, { passive: true });
    area.addEventListener("pointerleave", clear);
    area.addEventListener("pointercancel", clear);
    window.addEventListener("blur", clear);
  }

  sync();
  media.addEventListener("change", sync);
  return () => {
    media.removeEventListener("change", sync);
    detach();
  };
}
