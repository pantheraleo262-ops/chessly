"use client";

import React from "react";
import { evalToWinPercent, formatEvalScore } from "@/lib/analysis/winProbability";

interface EvalBarProps {
  scoreCp: number | null;
  mate: number | null;
  isCheckmate?: boolean;
  flipped?: boolean;
  isAnalyzing?: boolean;
  className?: string;
}

export function EvalBar({
  scoreCp,
  mate,
  isCheckmate = false,
  flipped = false,
  isAnalyzing = false,
  className = "",
}: EvalBarProps) {
  const winPctWhite = evalToWinPercent(scoreCp, mate);
  const visualWhitePct =
    mate !== null ? (mate > 0 ? 100 : 0) : Math.max(4, Math.min(96, winPctWhite));
  const label = isCheckmate ? "#" : formatEvalScore(scoreCp, mate);
  const whiteAhead = mate !== null ? mate > 0 : (scoreCp ?? 0) >= 0;

  const whiteBarStyle: React.CSSProperties = flipped
    ? { top: 0, height: `${visualWhitePct}%` }
    : { bottom: 0, height: `${visualWhitePct}%` };

  const labelAtTop = flipped ? whiteAhead : !whiteAhead;

  return (
    <div
      className={`relative w-8 shrink-0 rounded-xl overflow-hidden border border-slate-300/90 bg-slate-800 shadow-inner select-none ${className}`}
      title={`Evaluation: ${label} (White Win%: ${winPctWhite.toFixed(1)}%)`}
      aria-label={`Position evaluation ${label}`}
    >
      {/* White portion */}
      <div
        className="absolute inset-x-0 bg-white transition-[height] duration-300 ease-out"
        style={whiteBarStyle}
      />

      {/* Midline tick */}
      <div className="absolute inset-x-0 top-1/2 h-px bg-slate-400/50 pointer-events-none" />

      {/* High-contrast numeric score label anchored at the winning side's end */}
      <div
        className={`absolute inset-x-0 flex justify-center pointer-events-none px-0.5 ${
          labelAtTop ? "top-1.5" : "bottom-1.5"
        }`}
      >
        <span
          className={`font-mono text-[10px] font-extrabold leading-none tracking-tight ${
            whiteAhead ? "text-slate-900" : "text-white"
          } ${isAnalyzing ? "opacity-75" : ""}`}
        >
          {label.replace("+", "+")}
        </span>
      </div>
    </div>
  );
}
