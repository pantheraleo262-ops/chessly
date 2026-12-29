"use client";

import React, { useEffect, useRef } from "react";
import type { MoveClassification } from "@/lib/analysis/types";

interface BoardCelebrationOverlayProps {
  /** Unique trigger key so stepping onto a move fires a one-shot effect */
  triggerKey: string;
  classification?: MoveClassification | null;
  destinationSquare?: string | null;
  flipped?: boolean;
  isCheckmate?: boolean;
  result?: string;
  enabled?: boolean;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

function squareCenterNormalized(sq: string, flipped: boolean): { nx: number; ny: number } {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]);
  if (f < 0 || Number.isNaN(r)) return { nx: 0.5, ny: 0.5 };
  const col = flipped ? 7 - f : f;
  const row = flipped ? r - 1 : 8 - r;
  return { nx: (col + 0.5) / 8, ny: (row + 0.5) / 8 };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
  rot: number;
  vrot: number;
  kind: "star" | "confetti";
}

export function BoardCelebrationOverlay({
  triggerKey,
  classification,
  destinationSquare,
  flipped = false,
  isCheckmate = false,
  result = "1-0",
  enabled = true,
}: BoardCelebrationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const shouldCelebrateBrilliant = enabled && (classification === "brilliant" || isCheckmate);

  useEffect(() => {
    if (!shouldCelebrateBrilliant) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const origin = destinationSquare
      ? squareCenterNormalized(destinationSquare, flipped)
      : { nx: 0.5, ny: 0.5 };
    const ox = origin.nx * w;
    const oy = origin.ny * h;

    const palette = isCheckmate
      ? ["#f59e0b", "#fbbf24", "#10b981", "#38bdf8", "#ffffff"]
      : ["#0d9488", "#06b6d4", "#22d3ee", "#fbbf24", "#ffffff"];

    const count = isCheckmate ? 44 : 34;
    const particles: Particle[] = Array.from({ length: count }, (_, idx) => {
      const angle = (Math.PI * 2 * idx) / count + (Math.random() - 0.5) * 0.4;
      const speed = 1.6 + Math.random() * 4.4;
      return {
        x: ox,
        y: oy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isCheckmate ? 1.5 : 0.6),
        size: 3 + Math.random() * 4.5,
        color: palette[idx % palette.length],
        alpha: 1,
        decay: 0.014 + Math.random() * 0.01,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.2,
        kind: idx % 2 === 0 ? "star" : "confetti",
      };
    });

    let raf = 0;
    const startTime = performance.now();

    const drawStar = (x: number, y: number, r: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.35), Math.sin(a + Math.PI / 4) * (r * 0.35));
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const tick = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, w, h);

      let alive = 0;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.075; // gentle gravity
        p.vx *= 0.985;
        p.rot += p.vrot;
        p.alpha = Math.max(0, p.alpha - p.decay);
        if (p.alpha <= 0.02) continue;
        alive += 1;

        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        if (p.kind === "star") {
          drawStar(p.x, p.y, p.size * 1.15, p.rot);
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.6);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;

      if (alive > 0 && elapsed < 1150) {
        raf = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, w, h);
    };
  }, [triggerKey, shouldCelebrateBrilliant, destinationSquare, flipped, isCheckmate]);

  if (!enabled && !isCheckmate) return null;

  const dest = destinationSquare ? squareCenterNormalized(destinationSquare, flipped) : null;

  return (
    <div className="absolute inset-0 pointer-events-none z-25 overflow-hidden rounded-xl">
      {/* Whole-board Canvas burst for Brilliant (!!) & Checkmate */}
      {shouldCelebrateBrilliant && (
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      )}

      {/* Luminous border ripple on Brilliant (!!) */}
      {enabled && classification === "brilliant" && (
        <div
          key={`brilliant-ring-${triggerKey}`}
          className="animate-brilliant-border absolute inset-0 rounded-xl ring-3 ring-teal-400/80"
        />
      )}

      {/* Great (!) expanding electric-blue halo on square */}
      {enabled && classification === "great" && dest && (
        <div
          key={`great-${triggerKey}`}
          className="animate-square-halo absolute w-[12.5%] h-[12.5%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-500"
          style={{ left: `${dest.nx * 100}%`, top: `${dest.ny * 100}%` }}
        />
      )}

      {/* Tricky (!?) playful purple glint on square */}
      {enabled && classification === "tricky" && dest && (
        <div
          key={`tricky-${triggerKey}`}
          className="animate-square-halo absolute w-[12.5%] h-[12.5%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-violet-500"
          style={{ left: `${dest.nx * 100}%`, top: `${dest.ny * 100}%` }}
        />
      )}

      {/* Blunder (??) / Miss (x) crimson danger pulse on square */}
      {enabled && (classification === "blunder" || classification === "miss") && dest && (
        <div
          key={`danger-${triggerKey}`}
          className="animate-square-danger absolute w-[12.5%] h-[12.5%] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-red-500/30 ring-2 ring-red-500"
          style={{ left: `${dest.nx * 100}%`, top: `${dest.ny * 100}%` }}
        />
      )}

      {/* Checkmate banner pill */}
      {isCheckmate && (
        <div className="animate-badge-pop absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-slate-900/90 text-white border border-amber-400/60 px-3 py-1 text-xs font-bold shadow-lg flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden>👑</span>
          <span>Checkmate · {result !== "*" ? result : "1-0"}</span>
        </div>
      )}
    </div>
  );
}
