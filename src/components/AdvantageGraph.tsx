"use client";

import React, { useMemo, useState } from "react";
import type { PositionEvaluation } from "@/lib/engine/types";
import { CLASSIFICATION_META, type AnalyzedMove } from "@/lib/analysis/types";
import { evalToGraphValue, formatEvalScore } from "@/lib/analysis/winProbability";

interface AdvantageGraphProps {
  totalPlies: number;
  evalMap: Map<number, PositionEvaluation>;
  analyzedMoves: Map<number, AnalyzedMove>;
  currentPly: number;
  onSelectPly: (ply: number) => void;
  height?: number;
}

const KEY_BADGE_CLASSES = new Set(["blunder", "miss", "mistake", "great", "brilliant"]);

export function AdvantageGraph({
  totalPlies,
  evalMap,
  analyzedMoves,
  currentPly,
  onSelectPly,
  height = 112,
}: AdvantageGraphProps) {
  const [hoverPly, setHoverPly] = useState<number | null>(null);
  const width = 560;
  const padX = 8;
  const padY = 10;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const midY = padY + innerH / 2;

  const points = useMemo(() => {
    const arr: Array<{ ply: number; x: number; y: number; val: number; ev: PositionEvaluation }> = [];
    const denom = Math.max(1, totalPlies);
    for (let ply = 0; ply <= totalPlies; ply++) {
      const ev = evalMap.get(ply);
      if (!ev) continue;
      const val = evalToGraphValue(ev.scoreCp, ev.mate);
      const x = padX + (ply / denom) * innerW;
      // +10 => top (padY), -10 => bottom (padY + innerH)
      const y = midY - (val / 10) * (innerH / 2);
      arr.push({ ply, x, y, val, ev });
    }
    return arr;
  }, [totalPlies, evalMap, innerW, innerH, midY]);

  const { linePath, whiteAreaPath, blackAreaPath } = useMemo(() => {
    if (points.length === 0) return { linePath: "", whiteAreaPath: "", blackAreaPath: "" };
    const line = points
      .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");
    const firstX = points[0].x.toFixed(1);
    const lastX = points[points.length - 1].x.toFixed(1);
    const area = `${line} L${lastX},${midY} L${firstX},${midY} Z`;
    return { linePath: line, whiteAreaPath: area, blackAreaPath: area };
  }, [points, midY]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const svgX = relX * width;
    const ply = Math.round(((svgX - padX) / innerW) * totalPlies);
    setHoverPly(Math.max(0, Math.min(totalPlies, ply)));
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const svgX = relX * width;
    const ply = Math.round(((svgX - padX) / innerW) * totalPlies);
    onSelectPly(Math.max(0, Math.min(totalPlies, ply)));
  };

  const denom = Math.max(1, totalPlies);
  const activeX = padX + (currentPly / denom) * innerW;
  const hoverEv = hoverPly !== null ? evalMap.get(hoverPly) : undefined;
  const hoverMove = hoverPly !== null ? analyzedMoves.get(hoverPly) : undefined;

  return (
    <div className="relative rounded-xl border border-slate-200/80 bg-white/75 p-2 select-none">
      <div className="flex items-center justify-between px-1 mb-1 text-[10px] font-medium text-slate-500">
        <span>Advantage Timeline</span>
        <span className="font-mono text-slate-600">
          {hoverPly !== null && hoverEv
            ? `${hoverMove ? `${hoverMove.moveNumber}.${hoverMove.color === "b" ? ".." : ""}${hoverMove.san} ` : "Start "}${formatEvalScore(hoverEv.scoreCp, hoverEv.mate)}`
            : `${points.length}/${totalPlies + 1} evaluated`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-[96px] cursor-pointer overflow-visible"
        onMouseMove={handlePointerMove}
        onMouseLeave={() => setHoverPly(null)}
        onClick={handleClick}
      >
        <defs>
          <clipPath id="chessley-above-mid">
            <rect x="0" y="0" width={width} height={midY} />
          </clipPath>
          <clipPath id="chessley-below-mid">
            <rect x="0" y={midY} width={width} height={height - midY} />
          </clipPath>
        </defs>

        {/* Background */}
        <rect x={padX} y={padY} width={innerW} height={innerH} rx="6" fill="#eef2f6" />

        {/* Subtle reference lines (+3 / -3) */}
        <line x1={padX} y1={midY - innerH * 0.15} x2={padX + innerW} y2={midY - innerH * 0.15} stroke="#cbd5e1" strokeWidth="0.7" strokeDasharray="3,3" />
        <line x1={padX} y1={midY + innerH * 0.15} x2={padX + innerW} y2={midY + innerH * 0.15} stroke="#cbd5e1" strokeWidth="0.7" strokeDasharray="3,3" />

        {/* Areas */}
        {whiteAreaPath && (
          <>
            <path d={whiteAreaPath} fill="#ffffff" fillOpacity="0.95" clipPath="url(#chessley-above-mid)" />
            <path d={blackAreaPath} fill="#1e293b" fillOpacity="0.78" clipPath="url(#chessley-below-mid)" />
          </>
        )}

        {/* Zero midline */}
        <line x1={padX} y1={midY} x2={padX + innerW} y2={midY} stroke="#94a3b8" strokeWidth="1" />

        {/* Eval curve */}
        {linePath && (
          <path d={linePath} fill="none" stroke="#334155" strokeWidth="1.6" strokeLinejoin="round" />
        )}

        {/* Key moment dots */}
        {points.map((p) => {
          const m = analyzedMoves.get(p.ply);
          if (!m || !KEY_BADGE_CLASSES.has(m.classification)) return null;
          const color = CLASSIFICATION_META[m.classification].badgeBg;
          return (
            <circle
              key={p.ply}
              cx={p.x}
              cy={p.y}
              r={p.ply === currentPly ? 4.8 : 3.2}
              fill={color}
              stroke="#ffffff"
              strokeWidth="1.2"
            />
          );
        })}

        {/* Active ply hairline */}
        <line
          x1={activeX}
          y1={padY - 2}
          x2={activeX}
          y2={padY + innerH + 2}
          stroke="#2563eb"
          strokeWidth="2"
          strokeLinecap="round"
        />

        {/* Hover hairline */}
        {hoverPly !== null && (
          <line
            x1={padX + (hoverPly / denom) * innerW}
            y1={padY}
            x2={padX + (hoverPly / denom) * innerW}
            y2={padY + innerH}
            stroke="#64748b"
            strokeWidth="1"
            strokeDasharray="2,2"
          />
        )}
      </svg>
    </div>
  );
}
