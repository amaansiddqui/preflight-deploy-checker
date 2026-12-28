"use client";

import { useEffect, useRef } from "react";
import { trackPointer } from "./trackPointer";

export default function InteractiveBackground() {
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const background = layer.current;
    if (!background) return;
    const { style } = background;
    return trackPointer(document.documentElement, (x, y) => {
      style.setProperty("--mouse-x", x + "px");
      style.setProperty("--mouse-y", y + "px");
      style.setProperty("--drift-x", (x / window.innerWidth - .5) * 36 + "px");
      style.setProperty("--drift-y", (y / window.innerHeight - .5) * 28 + "px");
      background.toggleAttribute("data-tracking", true);
    }, () => {
      background.removeAttribute("data-tracking");
      style.removeProperty("--drift-x");
      style.removeProperty("--drift-y");
    });
  }, []);

  return (
    <div ref={layer} aria-hidden="true" className="fixed inset-0 -z-10 pointer-events-none overflow-hidden">
      <div className="ambientOrb violetOrb"/>
      <div className="ambientOrb indigoOrb"/>
      <div className="ambientGrid"/>
      <div className="cursorGlow"/>
    </div>
  );
}
