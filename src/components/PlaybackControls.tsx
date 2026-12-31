"use client";

import React from "react";
import {
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Lightbulb,
} from "lucide-react";
import { BlurIconSwap } from "@/components/MicroInteractions";

interface PlaybackControlsProps {
  currentPly: number;
  maxPly: number;
  isPlaying: boolean;
  showBestArrow: boolean;
  showNextHint: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onLast: () => void;
  onFlip: () => void;
  onToggleBestArrow: () => void;
  onToggleNextHint: () => void;
}

export function PlaybackControls({
  currentPly,
  maxPly,
  isPlaying,
  showBestArrow,
  showNextHint,
  onFirst,
  onPrev,
  onTogglePlay,
  onNext,
  onLast,
  onFlip,
  onToggleBestArrow,
  onToggleNextHint,
}: PlaybackControlsProps) {
  const btn =
    "btn-square-fill h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-700 hover:text-slate-900 active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition";

  return (
    <div className="glass-panel rounded-xl px-2 py-1 flex items-center justify-between gap-1.5 h-11">
      <div className="flex items-center gap-0.5">
        <button type="button" className={btn} onClick={onFirst} disabled={currentPly <= 0} title="Start (Up Arrow)">
          <ChevronsLeft size={16} />
        </button>
        <button type="button" className={btn} onClick={onPrev} disabled={currentPly <= 0} title="Previous (Left Arrow)">
          <ChevronLeft size={16} />
        </button>
        <button
          type="button"
          className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 text-white hover:bg-slate-800 active:scale-95 shadow-tinted-dark whitespace-nowrap transition text-xs font-medium"
          onClick={onTogglePlay}
          title={isPlaying ? "Pause (Space)" : "Auto-Play (Space)"}
        >
          <BlurIconSwap
            swapped={isPlaying}
            iconA={<Play size={14} />}
            iconB={<Pause size={14} />}
          />
          <span className="hidden sm:inline">{isPlaying ? "Pause" : "Play"}</span>
        </button>
        <button type="button" className={btn} onClick={onNext} disabled={currentPly >= maxPly} title="Next (Right Arrow)">
          <ChevronRight size={16} />
        </button>
        <button type="button" className={btn} onClick={onLast} disabled={currentPly >= maxPly} title="End (Down Arrow)">
          <ChevronsRight size={16} />
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleBestArrow}
          className={`btn-trace-outline h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium whitespace-nowrap border active:scale-95 transition ${
            showBestArrow
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-white/60 text-slate-600 border-slate-200/80 hover:bg-white"
          }`}
          title="Show Best Move for errors (green arrow)"
        >
          <Sparkles size={12} />
          <span className="hidden sm:inline">Show Best Move</span>
        </button>
        <button
          type="button"
          onClick={onToggleNextHint}
          className={`btn-trace-outline h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium whitespace-nowrap border active:scale-95 transition ${
            showNextHint
              ? "bg-blue-50 text-blue-700 border-blue-200"
              : "bg-white/60 text-slate-600 border-slate-200/80 hover:bg-white"
          }`}
          title="Opt-in hint showing the side-to-move's next best move"
        >
          <Lightbulb size={12} />
          <span className="hidden md:inline">Next Hint</span>
        </button>
        <button
          type="button"
          onClick={onFlip}
          className="btn-square-fill h-7 px-2 inline-flex items-center gap-1 rounded-lg text-[11px] font-medium whitespace-nowrap bg-white/60 text-slate-600 border border-slate-200/80 hover:bg-white hover:text-slate-900 active:scale-95 transition"
          title="Flip Board (F)"
        >
          <RotateCcw size={12} />
          <span className="hidden sm:inline">Flip</span>
        </button>
      </div>
    </div>
  );
}
