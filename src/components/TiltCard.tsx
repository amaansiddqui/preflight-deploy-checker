"use client";

import { useEffect, useRef, type HTMLAttributes } from "react";
import { trackPointer } from "./trackPointer";

interface Props extends HTMLAttributes<HTMLElement> {
  as?: "div" | "article" | "figure";
  maxTilt?: number;
  trackRegion?: boolean;
}

export default function TiltCard({
  as: Surface = "div", className = "", maxTilt = 7, trackRegion = false, children, ...props
}: Props) {
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = frame.current;
    if (!host) return;
    // Measure the stationary hit area so tilted edges never feed back into the angle.
    const area = trackRegion ? host.closest<HTMLElement>("[data-tilt-region]") ?? host : host;
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    return trackPointer(area, (x, y) => {
      const bounds = area.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const dx = clamp(2 * (x - bounds.left) / bounds.width - 1);
      const dy = clamp(2 * (y - bounds.top) / bounds.height - 1);
      host.style.setProperty("--tilt-x", -dy * maxTilt + "deg");
      host.style.setProperty("--tilt-y", dx * maxTilt + "deg");
      host.style.setProperty("--sheen-x", dx * 50 + "%");
      host.style.setProperty("--sheen-y", dy * 50 + "%");
      host.toggleAttribute("data-tilting", true);
    }, () => {
      host.removeAttribute("data-tilting");
      for (const name of ["--tilt-x", "--tilt-y", "--sheen-x", "--sheen-y"]) host.style.removeProperty(name);
    });
  }, [maxTilt, trackRegion]);

  return <div className="tiltFrame" ref={frame}>
    <Surface {...props} className={"tiltSurface " + className}>
      {children}
      <span className="tiltGlare" aria-hidden="true"/>
    </Surface>
  </div>;
}
