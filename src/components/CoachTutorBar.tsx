"use client";

import React from "react";
import { Volume2, VolumeX, Play, RotateCcw } from "lucide-react";
import type { AnalyzedMove, MoveClassification } from "@/lib/analysis/types";
import type { CoachMood } from "@/lib/preferences/userPrefs";
import { getMoodCoachingCopy } from "@/lib/analysis/coaching";
import { ClassificationBadge } from "@/components/ClassificationBadge";

interface CoachTutorBarProps {
  move: AnalyzedMove | null;
  mood: CoachMood;
  onChangeMood: (mood: CoachMood) => void;
  isStart: boolean;
  openingLabel?: string;
  gameSummaryLabel?: string;
  voiceDictation: boolean;
  onToggleVoiceDictation: () => void;
  onSpeakNow: () => void;
  onPlayBestLine?: () => void;
  canPlayBestLine?: boolean;
  playingBestLine?: boolean;
  onRetryMove?: () => void;
  canRetryMove?: boolean;
  drillFeedback?: { type: "success" | "try" | "hint"; text: string } | null;
}

function CoachAvatar({
  classification,
  mood,
  isCheckmate,
  drillSuccess,
}: {
  classification?: MoveClassification;
  mood: CoachMood;
  isCheckmate: boolean;
  drillSuccess: boolean;
}) {
  const isBrilliant = classification === "brilliant" || drillSuccess;
  const isGreat = classification === "great" || classification === "best";
  const isTricky = classification === "tricky" || classification === "inaccuracy";
  const isBad = classification === "blunder" || classification === "miss" || classification === "mistake";
  const isBook = classification === "book";

  const bgGradient = isCheckmate
    ? "from-amber-400 to-amber-500"
    : isBrilliant
      ? "from-teal-500 to-cyan-500"
      : isBad
        ? "from-rose-500 to-orange-500"
        : mood === "sassy"
          ? "from-violet-500 to-fuchsia-500"
          : mood === "critical"
            ? "from-slate-700 to-slate-900"
            : "from-blue-500 to-indigo-600";

  return (
    <div
      key={`${classification ?? "idle"}-${mood}-${isCheckmate}`}
      className={`animate-badge-pop relative w-11 h-11 rounded-2xl bg-gradient-to-br ${bgGradient} p-1 shadow-sm shrink-0 flex items-center justify-center`}
      title={mood === "cheerful" ? "Coach Sunny" : mood === "sassy" ? "Coach Cheeky" : "Coach Karpov"}
    >
      <svg viewBox="0 0 48 48" className="w-full h-full" aria-hidden="true">
        {/* Head */}
        <circle cx="24" cy="25" r="15" fill="#FFF7ED" stroke="#0F172A" strokeWidth="1.8" />
        {/* Hair / Crown */}
        {mood === "critical" ? (
          <path d="M10 21 C12 10, 36 10, 38 21 C34 15, 14 15, 10 21 Z" fill="#334155" />
        ) : mood === "sassy" ? (
          <path d="M10 22 C11 10, 26 7, 37 18 C32 13, 18 14, 10 22 Z" fill="#4C1D95" />
        ) : (
          <path d="M10 21 C13 11, 35 11, 38 21 C33 16, 15 16, 10 21 Z" fill="#92400E" />
        )}

        {/* Eyes reacting to classification */}
        {isBrilliant || isCheckmate ? (
          <>
            {/* Starry / happy eyes */}
            <path d="M16 23 L18.5 20.5 L21 23 L18.5 25.5 Z" fill="#0D9488" />
            <path d="M27 23 L29.5 20.5 L32 23 L29.5 25.5 Z" fill="#0D9488" />
          </>
        ) : isBad ? (
          <>
            {/* Shocked wide eyes */}
            <circle cx="18.5" cy="23" r="2.7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.4" />
            <circle cx="18.5" cy="23.5" r="1.1" fill="#0F172A" />
            <circle cx="29.5" cy="23" r="2.7" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.4" />
            <circle cx="29.5" cy="23.5" r="1.1" fill="#0F172A" />
            <path d="M15 18.5 L21 20" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M33 18.5 L27 20" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : isTricky ? (
          <>
            {/* Raised eyebrow smirk */}
            <circle cx="18.5" cy="23.5" r="1.6" fill="#0F172A" />
            <circle cx="29.5" cy="23.5" r="1.6" fill="#0F172A" />
            <path d="M15 19.5 Q18.5 17 22 19.5" fill="none" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="27" y1="20" x2="32.5" y2="20" stroke="#0F172A" strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <circle cx="18.5" cy="23.5" r="1.7" fill="#0F172A" />
            <circle cx="29.5" cy="23.5" r="1.7" fill="#0F172A" />
          </>
        )}

        {/* Glasses for Book or Critical GM */}
        {(isBook || mood === "critical") && (
          <g fill="none" stroke="#1E293B" strokeWidth="1.3">
            <rect x="14.5" y="20.5" width="8" height="6" rx="2" />
            <rect x="25.5" y="20.5" width="8" height="6" rx="2" />
            <line x1="22.5" y1="23" x2="25.5" y2="23" />
          </g>
        )}

        {/* Mouth */}
        {isCheckmate || isBrilliant || isGreat ? (
          <path d="M18.5 30 Q24 35.5 29.5 30" fill="none" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />
        ) : isBad ? (
          <ellipse cx="24" cy="31.5" rx="2.6" ry="3.1" fill="#DC2626" stroke="#0F172A" strokeWidth="1.3" />
        ) : isTricky ? (
          <path d="M19 31 Q24.5 33.5 29.5 29.5" fill="none" stroke="#0F172A" strokeWidth="1.7" strokeLinecap="round" />
        ) : (
          <path d="M19.5 30.5 Q24 33.5 28.5 30.5" fill="none" stroke="#0F172A" strokeWidth="1.7" strokeLinecap="round" />
        )}
      </svg>

      {isCheckmate && (
        <span className="absolute -top-1.5 -right-1.5 text-xs leading-none" aria-hidden>
          👑
        </span>
      )}
    </div>
  );
}

const MOODS: Array<{ id: CoachMood; label: string; title: string }> = [
  { id: "cheerful", label: "Sunny", title: "Cheerful & Helpful (Coach Sunny)" },
  { id: "sassy", label: "Cheeky", title: "Sassy & Playful (Coach Cheeky)" },
  { id: "critical", label: "Karpov", title: "Critical GM (Coach Karpov)" },
];

export function CoachTutorBar({
  move,
  mood,
  onChangeMood,
  isStart,
  openingLabel,
  gameSummaryLabel,
  voiceDictation,
  onToggleVoiceDictation,
  onSpeakNow,
  onPlayBestLine,
  canPlayBestLine = false,
  playingBestLine = false,
  onRetryMove,
  canRetryMove = false,
  drillFeedback = null,
}: CoachTutorBarProps) {
  const isCheckmate = move?.coaching?.motif === "Checkmate";
  const copy = getMoodCoachingCopy(move, mood, {
    isStart,
    openingLabel,
    gameSummaryLabel,
  });

  const headline = drillFeedback
    ? drillFeedback.type === "success"
      ? "Solved! Great find"
      : drillFeedback.type === "hint"
        ? "Coach Hint"
        : "Not quite — keep looking"
    : copy.headline;
  const explanation = drillFeedback ? drillFeedback.text : copy.explanation;

  const isErrorMove =
    move &&
    (move.classification === "blunder" ||
      move.classification === "miss" ||
      move.classification === "mistake" ||
      move.classification === "inaccuracy");

  return (
    <div
      key={`${move?.ply ?? 0}-${mood}-${drillFeedback?.type ?? "none"}`}
      className="glass-panel rounded-2xl px-2.5 py-2 flex items-center gap-2.5 min-h-[68px]"
    >
      <CoachAvatar
        classification={move?.classification}
        mood={mood}
        isCheckmate={Boolean(isCheckmate)}
        drillSuccess={drillFeedback?.type === "success"}
      />

      {/* Speech Bubble Content */}
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0">
            {move && <ClassificationBadge classification={move.classification} size="xs" />}
            <span className="text-xs font-bold text-slate-900 truncate">{headline}</span>
            <span className="hidden sm:inline text-[11px] font-medium text-slate-600 whitespace-nowrap">
              · {copy.coachName}
            </span>
          </div>

          {/* Mood switcher + Voice Dictation */}
          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
              {MOODS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMood(m.id)}
                  title={m.title}
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold whitespace-nowrap transition-colors ${
                    mood === m.id
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-700 hover:text-slate-900"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onSpeakNow}
              className="w-6 h-6 rounded-lg border border-slate-200/80 bg-white/80 hover:bg-white inline-flex items-center justify-center text-slate-700 transition"
              title="Read coaching aloud"
              aria-label="Speak coaching remark"
            >
              <Volume2 size={12} />
            </button>
            <button
              type="button"
              onClick={onToggleVoiceDictation}
              className={`px-1.5 h-6 rounded-lg border text-[10px] font-semibold whitespace-nowrap inline-flex items-center gap-0.5 transition-colors ${
                voiceDictation
                  ? "bg-blue-600 text-white border-blue-600"
                  : "bg-white/80 text-slate-600 border-slate-200/80 hover:text-slate-900"
              }`}
              title={voiceDictation ? "Auto-dictation ON" : "Auto-dictation OFF"}
            >
              {voiceDictation ? <Volume2 size={10} /> : <VolumeX size={10} />}
              <span className="hidden md:inline">Auto</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-normal text-slate-700 leading-snug line-clamp-2 flex-1">
            {explanation}
          </p>

          {/* Quick Action Chips */}
          {(canPlayBestLine || (canRetryMove && isErrorMove)) && (
            <div className="flex items-center gap-1 shrink-0">
              {canPlayBestLine && onPlayBestLine && (
                <button
                  type="button"
                  onClick={onPlayBestLine}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap border transition-colors ${
                    playingBestLine
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-tinted-emerald"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  }`}
                  title="Animate the engine's best continuation on the board"
                >
                  <Play size={10} />
                  <span>{playingBestLine ? "Playing…" : "Best Line"}</span>
                </button>
              )}
              {canRetryMove && isErrorMove && onRetryMove && (
                <button
                  type="button"
                  onClick={onRetryMove}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap transition-colors"
                  title="Step back and try finding a better move directly on the board"
                >
                  <RotateCcw size={10} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
