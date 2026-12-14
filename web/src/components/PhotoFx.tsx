"use client";

import { useRef, type ReactNode } from "react";

/**
 * Effetto "spaziale" per le foto prodotto: inclinazione 3D che segue dito/mouse,
 * riflesso di luce e onda al click. Nessun re-render React (solo variabili CSS),
 * disattivato con prefers-reduced-motion.
 */
export default function PhotoFx({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const glareRef = useRef<HTMLDivElement>(null);

  const reduced = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function move(e: React.PointerEvent<HTMLDivElement>) {
    const frame = frameRef.current;
    const layer = layerRef.current;
    const glare = glareRef.current;
    if (!frame || !layer || !glare || reduced()) return;
    const r = frame.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    layer.style.transition = "transform 80ms ease-out";
    layer.style.transform = `perspective(700px) rotateY(${(x - 0.5) * 14}deg) rotateX(${(0.5 - y) * 14}deg) scale(1.08)`;
    glare.style.opacity = "1";
    glare.style.background = `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,0.28), transparent 55%)`;
  }

  function leave() {
    const layer = layerRef.current;
    const glare = glareRef.current;
    if (layer) {
      layer.style.transition = "transform 500ms cubic-bezier(.2,.8,.2,1)";
      layer.style.transform = "";
    }
    if (glare) glare.style.opacity = "0";
  }

  function click(e: React.MouseEvent<HTMLDivElement>) {
    const frame = frameRef.current;
    const layer = layerRef.current;
    if (!frame || !layer || reduced()) return;
    const r = frame.getBoundingClientRect();
    const ripple = document.createElement("span");
    const size = Math.max(r.width, r.height) * 1.4;
    Object.assign(ripple.style, {
      position: "absolute",
      left: `${e.clientX - r.left - size / 2}px`,
      top: `${e.clientY - r.top - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: "9999px",
      background: "radial-gradient(circle, rgba(255,255,255,0.55), rgba(224,16,16,0.25) 45%, transparent 70%)",
      pointerEvents: "none",
      transform: "scale(0)",
      opacity: "1",
      transition: "transform 650ms cubic-bezier(.2,.8,.2,1), opacity 650ms ease-out",
      zIndex: "5",
    } as CSSStyleDeclaration);
    frame.appendChild(ripple);
    requestAnimationFrame(() => {
      ripple.style.transform = "scale(1)";
      ripple.style.opacity = "0";
    });
    layer.style.transition = "transform 450ms cubic-bezier(.2,.8,.2,1)";
    layer.style.transform = "perspective(700px) scale(1.18)";
    window.setTimeout(() => ripple.remove(), 700);
  }

  return (
    <div
      ref={frameRef}
      onPointerMove={move}
      onPointerDown={move}
      onPointerLeave={leave}
      onPointerUp={(e) => e.pointerType !== "mouse" && leave()}
      onClick={click}
      className={`relative overflow-hidden ${className}`}
    >
      <div ref={layerRef} className="absolute inset-0 will-change-transform">
        {children}
      </div>
      <div
        ref={glareRef}
        className="pointer-events-none absolute inset-0 z-[4] opacity-0 transition-opacity duration-300"
      />
    </div>
  );
}
