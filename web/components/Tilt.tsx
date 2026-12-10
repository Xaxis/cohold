"use client";

/**
 * Holds a certificate in the hand: it leans toward a mouse and a sheen of foil follows the pointer
 * across it, as light catches the iris ink on a banknote. Touch and keyboard readers get it at rest.
 * With reduced motion it lies flat (globals.css).
 */
import { useRef } from "react";

export function Tilt({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${((0.5 - y) * 9).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((x - 0.5) * 13).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
    el.dataset.held = "";
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    for (const p of ["--rx", "--ry", "--mx", "--my"]) el.style.removeProperty(p);
    delete el.dataset.held;
  };
  return (
    <div
      ref={ref}
      className={`tilt${className ? ` ${className}` : ""}`}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
    </div>
  );
}
