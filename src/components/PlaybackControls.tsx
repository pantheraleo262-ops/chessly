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
} from "lucide-react";

interface PlaybackControlsProps {
  currentPly: number;
  maxPly: number;
  isPlaying: boolean;
  showBestArrow: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onLast: () => void;
  onFlip: () => void;
  onToggleBestArrow: () => void;
}

export function PlaybackControls({
  currentPly,
  maxPly,
  isPlaying,
  showBestArrow,
  onFirst,
  onPrev,
  onTogglePlay,
  onNext,
  onLast,
  onFlip,
  onToggleBestArrow,
}: PlaybackControlsProps) {
  const btn =
    "h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-700 hover:bg-white/90 hover:text-slate-900 active:scale-95 disabled:opacity-35 disabled:pointer-events-none transition";

  return (
    <div className="glass-panel rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
      <div className="flex items-center gap-0.5">
        <button type="button" className={btn} onClick={onFirst} disabled={currentPly <= 0} title="Start (Up Arrow)">
          <ChevronsLeft size={18} />
        </button>
        <button type="button" className={btn} onClick={onPrev} disabled={currentPly <= 0} title="Previous (Left Arrow)">
          <ChevronLeft size={18} />
        </button>
        <button
          type="button"
          className="h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 active:scale-95 transition text-xs font-medium"
          onClick={onTogglePlay}
          title={isPlaying ? "Pause (Space)" : "Auto-Play (Space)"}
        >
          {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          <span className="hidden sm:inline">{isPlaying ? "Pause" : "Play"}</span>
        </button>
        <button type="button" className={btn} onClick={onNext} disabled={currentPly >= maxPly} title="Next (Right Arrow)">
          <ChevronRight size={18} />
        </button>
        <button type="button" className={btn} onClick={onLast} disabled={currentPly >= maxPly} title="End (Down Arrow)">
          <ChevronsRight size={18} />
        </button>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleBestArrow}
          className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium border transition ${
            showBestArrow
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-white/60 text-slate-600 border-slate-200/80 hover:bg-white"
          }`}
          title="Toggle Best Move Arrow on Board"
        >
          <Sparkles size={13} />
          <span className="hidden sm:inline">Best Line</span>
        </button>
        <button
          type="button"
          onClick={onFlip}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-medium bg-white/60 text-slate-600 border border-slate-200/80 hover:bg-white hover:text-slate-900 transition"
          title="Flip Board (F)"
        >
          <RotateCcw size={13} />
          <span className="hidden sm:inline">Flip</span>
        </button>
      </div>
    </div>
  );
}
