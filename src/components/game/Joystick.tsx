"use client";

import { useRef, useState } from "react";
import { input, updateAxes } from "@/lib/input";
import { useUI } from "@/lib/uiStore";

const RADIUS = 46; // toplun serbestçe oynayabileceği yarıçap

export default function Joystick() {
  const isTouch = useUI((s) => s.isTouch);
  const baseRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(false);
  const joyId = useRef<number | null>(null);

  const setThumb = (dx: number, dy: number, moving: boolean) => {
    const t = thumbRef.current;
    if (!t) return;
    t.style.transform = `translate(${dx}px, ${dy}px)`;
    t.classList.toggle("active", moving);
  };

  const handle = (e: React.PointerEvent) => {
    const base = baseRef.current;
    if (!base) return;
    const r = base.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    input.joyX = dx / RADIUS;
    input.joyY = -dy / RADIUS; // yukarı = ileri
    updateAxes();
    setThumb(dx, dy, true);
  };

  const pd = (e: React.PointerEvent) => {
    if (joyId.current !== null) return;
    joyId.current = e.pointerId;
    setActive(true);
    try {
      baseRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* yoksay */
    }
    handle(e);
  };

  const pm = (e: React.PointerEvent) => {
    if (e.pointerId !== joyId.current) return;
    handle(e);
  };

  const pu = (e: React.PointerEvent) => {
    if (e.pointerId !== joyId.current) return;
    joyId.current = null;
    setActive(false);
    input.joyX = 0;
    input.joyY = 0;
    updateAxes();
    setThumb(0, 0, false);
  };

  return (
    <div
      ref={baseRef}
      className={`joy ${isTouch ? "on" : ""}`}
      onPointerDown={pd}
      onPointerMove={pm}
      onPointerUp={pu}
      onPointerCancel={pu}
    >
      <div className="cap">UÇUŞ</div>
      <div ref={thumbRef} className={`thumb ${active ? "active" : ""}`} />
    </div>
  );
}
