"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  ChevronDown,
  ChevronUp,
  Sparkles,
  CornerUpLeft,
  GitBranch,
  Lightbulb,
  Target,
  Award,
  Activity,
  List,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  Library,
  Zap,
  FileDown,
  ImageDown,
  Crown,
} from "lucide-react";
import type { EngineLine, PositionEvaluation } from "@/lib/engine/types";
import {
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  type AnalyzedMove,
  type GameReviewSummary,
  type MoveClassification,
} from "@/lib/analysis/types";
import type { ParsedGame } from "@/lib/chess/pgn";
import { buildAnnotatedPgn } from "@/lib/chess/annotatedPgn";
import { renderReviewCardPng } from "@/lib/export/reviewCardPng";
import { triggerDownload, type SavedGameRecord } from "@/lib/storage/gameLibrary";
import type { TablebaseResponse } from "@/app/api/engine/tablebase/route";
import { ClassificationBadge } from "@/components/ClassificationBadge";
import { AdvantageGraph } from "@/components/AdvantageGraph";
import { LibraryPanel } from "@/components/LibraryPanel";
import { NumberOdometer, SlidingTabBar, TextDecode } from "@/components/MicroInteractions";
import { formatEvalScore, evalToWinPercent, sideWinPercent } from "@/lib/analysis/winProbability";
import { accuracyToStatusColor } from "@/lib/analysis/accuracy";
import { buildGameStory, extractKeyMoments } from "@/lib/analysis/coaching";

export interface WhatIfState {
  active: boolean;
  anchorPly: number;
  moves: Array<{ san: string; uci: string; fenAfter: string; from: string; to: string }>;
  currentIndex: number;
  liveEval: PositionEvaluation | null;
  liveEvaluating: boolean;
  playedMoveComparison: {
    playedSan: string;
    playedEvalWhite: number | null;
    playedMateWhite: number | null;
    whatIfEvalWhite: number | null;
    whatIfMateWhite: number | null;
    deltaWinPctMover: number;
    deltaPawnsMover: number | null;
    classification: MoveClassification;
  } | null;
}

interface ReviewPanelProps {
  game: ParsedGame;
  currentPly: number;
  onSelectPly: (ply: number) => void;
  evalMap: Map<number, PositionEvaluation>;
  analyzedMoves: Map<number, AnalyzedMove>;
  summary: GameReviewSummary | null;
  opening: { eco: string; name: string } | null;
  isAnalyzing: boolean;
  analysisProgress: { done: number; total: number; pass?: 1 | 2 } | null;
  activeTab: "review" | "moves" | "engine" | "library";
  onChangeTab: (tab: "review" | "moves" | "engine" | "library") => void;
  whatIf: WhatIfState;
  onReturnToMain: () => void;
  onPlayPvLine: (fen: string, pvUci: string[], upToIdx: number) => void;
  onStepWhatIf: (idx: number) => void;
  liveEval: PositionEvaluation | null;
  liveEvaluating: boolean;
  currentFen: string;
  perspective: "w" | "b";
  libraryGames: SavedGameRecord[];
  activeGameId: string | null;
  onOpenLibraryGame: (record: SavedGameRecord) => void;
  onToggleLibraryStar: (id: string) => void;
  onUpdateLibraryMeta: (id: string, notes: string, tags: string[]) => void;
  onDeleteLibraryGame: (record: SavedGameRecord) => void;
  onImportLibraryJson: (jsonStr: string) => Promise<number>;
  onSaveCurrentGame: () => void;
  currentGameSaved: boolean;
  isOnline?: boolean;
}

function countFenPieces(fen: string): number {
  const board = fen.split(" ")[0] || "";
  let count = 0;
  for (const ch of board) {
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) count += 1;
  }
  return count;
}

export function ReviewPanel({
  game,
  currentPly,
  onSelectPly,
  evalMap,
  analyzedMoves,
  summary,
  opening,
  isAnalyzing,
  analysisProgress,
  activeTab,
  onChangeTab,
  whatIf,
  onReturnToMain,
  onPlayPvLine,
  onStepWhatIf,
  liveEval,
  liveEvaluating,
  currentFen,
  perspective,
  libraryGames,
  activeGameId,
  onOpenLibraryGame,
  onToggleLibraryStar,
  onUpdateLibraryMeta,
  onDeleteLibraryGame,
  onImportLibraryJson,
  onSaveCurrentGame,
  currentGameSaved,
  isOnline = true,
}: ReviewPanelProps) {
  const [showAllClasses, setShowAllClasses] = useState(false);
  const [reportColor, setReportColor] = useState<"w" | "b">(perspective);
  const [cardStatus, setCardStatus] = useState<string | null>(null);
  const [tablebase, setTablebase] = useState<TablebaseResponse | null>(null);
  const [tablebaseLoading, setTablebaseLoading] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const pieceCount = countFenPieces(currentFen);
  const syzygyEligible = activeTab === "engine" && isOnline && pieceCount > 0 && pieceCount <= 7;

  useEffect(() => {
    if (!syzygyEligible) return;
    let active = true;
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (active) setTablebaseLoading(true);
    });
    fetch(`/api/engine/tablebase?fen=${encodeURIComponent(currentFen)}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: TablebaseResponse | null) => {
        if (!active) return;
        setTablebase(data);
        setTablebaseLoading(false);
      })
      .catch(() => {
        if (active) setTablebaseLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [syzygyEligible, currentFen]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof window === "undefined") return;
    try {
      const saved = window.sessionStorage.getItem(`chessley_scroll_tab_${activeTab}`);
      el.scrollTop = saved ? Number(saved) || 0 : 0;
    } catch {
      // Ignore storage errors
    }
  }, [activeTab]);

  const activeMove = analyzedMoves.get(currentPly) ?? null;
  const displayedEval = whatIf.active ? whatIf.liveEval : liveEval ?? evalMap.get(currentPly) ?? null;
  const pvLines: EngineLine[] = displayedEval?.lines ?? activeMove?.pvLinesAfter ?? [];

  const visibleClassifications = showAllClasses
    ? CLASSIFICATION_ORDER
    : CLASSIFICATION_ORDER.filter((c) => CLASSIFICATION_META[c].primary || c === "tricky");

  const keyMoments = extractKeyMoments(analyzedMoves);
  const gameStory = buildGameStory(game, analyzedMoves, summary);

  const movePairs: Array<{ num: number; w?: typeof game.moves[number]; b?: typeof game.moves[number] }> = [];
  for (let i = 0; i < game.moves.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      w: game.moves[i],
      b: game.moves[i + 1],
    });
  }

  return (
    <div className="glass-panel rounded-2xl flex flex-col h-full min-h-[480px] lg:min-h-0 overflow-hidden">
      {/* What-If Active Banner */}
      {whatIf.active && (
        <div className="px-4 py-2 bg-violet-50/95 border-b border-violet-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs text-violet-900 min-w-0">
            <GitBranch size={14} className="text-violet-600 shrink-0" />
            <span className="font-semibold truncate">
              What-If Branch from move {Math.floor(whatIf.anchorPly / 2) + 1}
            </span>
          </div>
          <button
            type="button"
            onClick={onReturnToMain}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white px-2.5 py-1 text-[11px] font-semibold shrink-0 transition"
          >
            <CornerUpLeft size={12} />
            <span>Return to Main Game</span>
          </button>
        </div>
      )}

      {/* Sticky SlidingTabBar */}
      <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-slate-200/70">
        <SlidingTabBar
          activeTab={activeTab}
          onChange={(id) => onChangeTab(id as "review" | "moves" | "engine" | "library")}
          tabs={[
            { id: "review", label: "Review", icon: <Award size={13} /> },
            { id: "moves", label: "Moves", icon: <List size={13} /> },
            {
              id: "engine",
              label: whatIf.active ? "What-If" : "Engine",
              icon: <Cpu size={13} />,
            },
            {
              id: "library",
              label: "Library",
              icon: <Library size={13} />,
              badge: libraryGames.length,
            },
          ]}
        />
      </div>

      {/* Tab Content */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          try {
            window.sessionStorage.setItem(
              `chessley_scroll_tab_${activeTab}`,
              String(e.currentTarget.scrollTop),
            );
          } catch {
            // Ignore storage errors
          }
        }}
        key={activeTab}
        className="animate-tab-fade flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3"
      >
        {/* ==================== TAB 1: REVIEW & METRICS ==================== */}
        {activeTab === "review" && (
          <>
            {/* Progressive Analysis Banner */}
            {isAnalyzing && analysisProgress && (
              <div className="relative overflow-hidden rounded-xl bg-blue-50/90 border border-blue-200 px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-blue-800">
                <span aria-hidden="true" className="absolute inset-0 skeleton-handoff pointer-events-none opacity-60" />
                <span className="relative z-10 flex items-center gap-2">
                  <Activity size={13} className="animate-pulse text-blue-600" />
                  <span className="font-medium tabular-nums">
                    {analysisProgress.pass === 2
                      ? "Step 2 of 2 · Deepening critical moments…"
                      : `Step 1 of 2 · Scanning ${analysisProgress.done}/${analysisProgress.total} plies…`}
                  </span>
                </span>
                <span className="relative z-10 font-mono text-[11px] font-semibold">
                  {Math.round((analysisProgress.done / Math.max(1, analysisProgress.total)) * 100)}%
                </span>
              </div>
            )}

            {/* Game Story Card + Opening Pill */}
            {gameStory && (
              <div className="rounded-2xl bg-gradient-to-br from-white/90 to-slate-50/90 border border-slate-200/80 p-3 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-700">
                    <Zap size={11} />
                    <span>Game Story</span>
                  </span>
                  {opening && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800 bg-amber-50 border border-amber-200/80 rounded-full px-2 py-0.5 truncate max-w-[230px]">
                      <BookOpen size={10} />
                      <span className="font-mono font-bold">{opening.eco}</span>
                      <TextDecode text={opening.name} className="truncate" />
                    </span>
                  )}
                </div>
                <blockquote className="hang-quote max-w-[65ch] text-xs font-medium text-slate-800 leading-snug">
                  &ldquo;{gameStory}&rdquo;
                </blockquote>
                {summary && (
                  <div className="pt-1 flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const pgnStr = buildAnnotatedPgn(game, analyzedMoves, summary);
                        const safe = `${game.white}_vs_${game.black}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                        triggerDownload(`${safe}_annotated.pgn`, pgnStr, "application/x-chess-pgn");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition"
                      title="Export annotated PGN with NAG badges, %eval tags, and coaching comments"
                    >
                      <FileDown size={12} className="text-blue-600" />
                      <span>Annotated .pgn</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const blob = await renderReviewCardPng(game, summary, gameStory);
                          const safe = `${game.white}_vs_${game.black}`.replace(/[^a-zA-Z0-9_-]/g, "_");
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `${safe}_chessley.png`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                          let copied = false;
                          if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
                            try {
                              await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
                              copied = true;
                            } catch {
                              // clipboard permission not granted
                            }
                          }
                          setCardStatus(copied ? "Saved & Copied!" : "PNG Saved!");
                          setTimeout(() => setCardStatus(null), 2600);
                        } catch {
                          setCardStatus("Export failed");
                          setTimeout(() => setCardStatus(null), 2200);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50/90 hover:bg-teal-100 text-teal-800 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition"
                      title="Download a 1200x630 PNG Game Review Card to share"
                    >
                      <ImageDown size={12} />
                      <span>{cardStatus ?? "Share Card"}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {!gameStory && opening && (
              <div className="rounded-xl bg-amber-50/75 border border-amber-200/80 px-3 py-1.5 flex items-center gap-2 text-[11px] text-amber-900">
                <BookOpen size={13} className="text-amber-700 shrink-0" />
                <span className="font-mono font-bold text-amber-800">{opening.eco}</span>
                <span className="truncate font-medium">{opening.name}</span>
              </div>
            )}

            {/* Key Moments Jump Strip */}
            {keyMoments.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-0.5">
                  Key Moments
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                  {keyMoments.map((km) => {
                    const isCur = km.ply === currentPly && !whatIf.active;
                    const meta = CLASSIFICATION_META[km.classification];
                    return (
                      <button
                        key={km.ply}
                        type="button"
                        onClick={() => onSelectPly(km.ply)}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-mono font-semibold border shrink-0 transition active:scale-95 ${
                          isCur
                            ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                            : `${meta.bgClass} ${meta.textClass} ${meta.borderClass} hover:brightness-95`
                        }`}
                      >
                        <span className="font-bold">
                          {km.isCheckmate ? "#" : meta.symbol}
                        </span>
                        <span>{km.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Accuracy & Estimated Game Rating */}
            {summary ? (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-white/90 border border-slate-200/80 p-3 text-center space-y-1 shadow-xs">
                    <div className="text-[11px] font-semibold text-slate-500 truncate flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-white border border-slate-400 inline-block" />
                      <span>{game.white}</span>
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
                      <NumberOdometer value={`${summary.whiteAccuracy.toFixed(1)}%`} />
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      <span>Est. Elo</span>
                      <NumberOdometer value={String(summary.whiteGameRating)} className="font-mono text-slate-900" />
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-900 text-white border border-slate-800 p-3 text-center space-y-1 shadow-tinted-dark">
                    <div className="text-[11px] font-semibold text-slate-300 truncate flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-700 border border-slate-500 inline-block" />
                      <span>{game.black}</span>
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                      <NumberOdometer value={`${summary.blackAccuracy.toFixed(1)}%`} />
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                      <span>Est. Elo</span>
                      <NumberOdometer value={String(summary.blackGameRating)} className="font-mono text-white" />
                    </div>
                  </div>
                </div>

                {/* Phase Ratings */}
                <div className="rounded-2xl bg-white/80 border border-slate-200/80 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Game Phase Ratings
                  </div>
                  <div className="space-y-1.5">
                    {summary.phases.map((p, idx) => (
                      <div
                        key={p.phase}
                        style={{ animationDelay: `${idx * 45}ms` }}
                        className="animate-stagger-in card-interactive flex items-center justify-between text-xs py-1 px-2 rounded-lg hover:bg-slate-100/80 transition cursor-pointer"
                        onClick={() => p.present && onSelectPly(p.startPly)}
                        title={p.present ? `Jump to ${p.label} (ply ${p.startPly})` : "Not reached"}
                      >
                        <div className="flex items-center gap-2 min-w-[110px]">
                          <span className="font-semibold text-slate-800">{p.label}</span>
                          {!p.present && <span className="text-[11px] text-slate-500">N/A</span>}
                        </div>
                        {p.present ? (
                          <div className="flex items-center gap-4">
                            <div className="flex items-center gap-1.5 w-20 justify-end">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  accuracyToStatusColor(p.whiteAccuracy) === "green"
                                    ? "bg-emerald-500"
                                    : accuracyToStatusColor(p.whiteAccuracy) === "amber"
                                      ? "bg-amber-500"
                                      : "bg-red-500"
                                }`}
                              />
                              <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                                {p.whiteAccuracy !== null ? `${p.whiteAccuracy.toFixed(0)}%` : "—"}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 w-20 justify-end">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  accuracyToStatusColor(p.blackAccuracy) === "green"
                                    ? "bg-emerald-500"
                                    : accuracyToStatusColor(p.blackAccuracy) === "amber"
                                      ? "bg-amber-500"
                                      : "bg-red-500"
                                }`}
                              />
                              <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                                {p.blackAccuracy !== null ? `${p.blackAccuracy.toFixed(0)}%` : "—"}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500">—</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Move Classification Summary Table */}
                <div className="rounded-2xl bg-white/80 border border-slate-200/80 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Move Classifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllClasses((s) => !s)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
                    >
                      <span>{showAllClasses ? "Compact" : "Show all 11"}</span>
                      {showAllClasses ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                  </div>
                  <div className="space-y-1">
                    {visibleClassifications.map((c) => {
                      const meta = CLASSIFICATION_META[c];
                      const wc = summary.counts.w[c] || 0;
                      const bc = summary.counts.b[c] || 0;
                      return (
                        <div
                          key={c}
                          className="grid grid-cols-[1fr_44px_44px] items-center px-1.5 py-0.5 text-xs rounded-md hover:bg-slate-100/70"
                        >
                          <div className="flex items-center gap-2">
                            <ClassificationBadge classification={c} size="xs" />
                            <span className="font-medium text-slate-700">{meta.label}</span>
                          </div>
                          <span className="text-right font-mono font-semibold text-slate-800 tabular-nums">
                            {wc}
                          </span>
                          <span className="text-right font-mono font-semibold text-slate-800 tabular-nums">
                            {bc}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Actionable Game Improvement Report */}
                <div className="rounded-2xl bg-white/85 border border-slate-200/80 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <Lightbulb size={13} className="text-amber-500" />
                      <span>Improvement Report</span>
                    </div>
                    <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[10px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setReportColor("w")}
                        className={`px-2 py-0.5 rounded-md transition ${
                          reportColor === "w" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                        }`}
                      >
                        White
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportColor("b")}
                        className={`px-2 py-0.5 rounded-md transition ${
                          reportColor === "b" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                        }`}
                      >
                        Black
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {summary.takeaways[reportColor].map((t, idx) => {
                      const icon =
                        t.severity === "urgent" ? (
                          <AlertTriangle size={14} className="text-red-500 shrink-0 mt-0.5" />
                        ) : t.severity === "focus" ? (
                          <Target size={14} className="text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                        );
                      return (
                        <button
                          key={t.area}
                          type="button"
                          onClick={() => t.relatedPly && onSelectPly(t.relatedPly)}
                          disabled={!t.relatedPly}
                          style={{ animationDelay: `${idx * 55}ms` }}
                          className="animate-stagger-in card-interactive w-full text-left rounded-xl border border-slate-200/70 bg-slate-50/70 hover:bg-white p-2.5 flex items-start gap-2 transition disabled:cursor-default"
                        >
                          {icon}
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-600">
                                {t.area}
                              </span>
                              <span className="truncate">{t.title}</span>
                            </div>
                            <p className="max-w-[65ch] text-[11px] text-slate-600 leading-snug">{t.detail}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-6 text-center space-y-2">
                <Sparkles size={22} className="mx-auto text-teal-600" />
                <div className="text-sm font-semibold text-slate-800">
                  Ready for Adaptive 2-Pass Review
                </div>
                <p className="max-w-[65ch] mx-auto text-xs text-slate-600 leading-relaxed">
                  Analyze this game to unlock all 11 Classification V2 badges, Coach moods &amp; voice
                  dictation, Brilliant sparkles, Blunder Lab drills, and top-3 takeaways.
                </p>
              </div>
            )}
          </>
        )}

        {/* ==================== TAB 2: MOVES & ADVANTAGE GRAPH ==================== */}
        {activeTab === "moves" && (
          <div className="flex flex-col h-full gap-3">
            <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200/80 bg-white/80 p-2 min-h-[240px]">
              <div className="space-y-0.5">
                {movePairs.map((pair) => {
                  const wAn = pair.w ? analyzedMoves.get(pair.w.ply) : undefined;
                  const bAn = pair.b ? analyzedMoves.get(pair.b.ply) : undefined;
                  const wActive = !whatIf.active && pair.w?.ply === currentPly;
                  const bActive = !whatIf.active && pair.b?.ply === currentPly;

                  return (
                    <div key={pair.num} className="space-y-0.5">
                      <div className="grid grid-cols-[32px_1fr_1fr] items-center gap-1 text-xs">
                        <span className="font-mono text-[11px] text-slate-400 pl-1 tabular-nums">
                          {pair.num}.
                        </span>

                        {pair.w ? (
                          <button
                            type="button"
                            onClick={() => onSelectPly(pair.w!.ply)}
                            className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-left transition ${
                              wActive
                                ? "bg-blue-600 text-white font-semibold shadow-xs"
                                : "hover:bg-slate-100 text-slate-800"
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {wAn && <ClassificationBadge classification={wAn.classification} size="xs" />}
                              <span className="font-mono">{pair.w.san}</span>
                            </span>
                            {wAn && wAn.classification !== "book" && (
                              <span
                                className={`font-mono text-[10px] tabular-nums ${
                                  wActive ? "text-blue-100" : "text-slate-400"
                                }`}
                              >
                                {wAn.accuracy.toFixed(0)}%
                              </span>
                            )}
                          </button>
                        ) : (
                          <div />
                        )}

                        {pair.b ? (
                          <button
                            type="button"
                            onClick={() => onSelectPly(pair.b!.ply)}
                            className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-left transition ${
                              bActive
                                ? "bg-blue-600 text-white font-semibold shadow-xs"
                                : "hover:bg-slate-100 text-slate-800"
                            }`}
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {bAn && <ClassificationBadge classification={bAn.classification} size="xs" />}
                              <span className="font-mono">{pair.b.san}</span>
                            </span>
                            {bAn && bAn.classification !== "book" && (
                              <span
                                className={`font-mono text-[10px] tabular-nums ${
                                  bActive ? "text-blue-100" : "text-slate-400"
                                }`}
                              >
                                {bAn.accuracy.toFixed(0)}%
                              </span>
                            )}
                          </button>
                        ) : (
                          <div />
                        )}
                      </div>

                      {whatIf.active &&
                        whatIf.moves.length > 0 &&
                        (whatIf.anchorPly === pair.w?.ply || whatIf.anchorPly === pair.b?.ply) && (
                          <div className="ml-8 my-1 rounded-lg bg-violet-50 border border-violet-200 px-2 py-1.5 flex items-center flex-wrap gap-1 text-[11px]">
                            <GitBranch size={11} className="text-violet-600 mr-0.5" />
                            {whatIf.moves.map((wm, idx) => (
                              <button
                                key={`${wm.uci}-${idx}`}
                                type="button"
                                onClick={() => onStepWhatIf(idx)}
                                className={`px-1.5 py-0.5 rounded font-mono transition ${
                                  idx === whatIf.currentIndex
                                    ? "bg-violet-600 text-white font-semibold"
                                    : "bg-white text-violet-800 hover:bg-violet-100"
                                }`}
                              >
                                {wm.san}
                              </button>
                            ))}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>

            <AdvantageGraph
              totalPlies={game.moves.length}
              evalMap={evalMap}
              analyzedMoves={analyzedMoves}
              currentPly={currentPly}
              onSelectPly={onSelectPly}
            />
          </div>
        )}

        {/* ==================== TAB 3: LIVE ENGINE / WHAT-IF COACH ==================== */}
        {activeTab === "engine" && (
          <div className="space-y-3.5">
            {whatIf.active && whatIf.playedMoveComparison && (
              <div className="rounded-2xl border border-violet-200 bg-violet-50/85 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClassificationBadge
                      classification={whatIf.playedMoveComparison.classification}
                      size="sm"
                    />
                    <span className="text-xs font-bold text-slate-900">
                      What-If Impact vs Played{" "}
                      <span className="font-mono">{whatIf.playedMoveComparison.playedSan}</span>
                    </span>
                  </div>
                </div>
                <div className="text-sm font-bold font-mono text-violet-900">
                  {whatIf.playedMoveComparison.deltaPawnsMover !== null
                    ? `${whatIf.playedMoveComparison.deltaPawnsMover >= 0 ? "+" : ""}${whatIf.playedMoveComparison.deltaPawnsMover.toFixed(1)} ${
                        whatIf.playedMoveComparison.deltaPawnsMover >= 0.05
                          ? "better"
                          : whatIf.playedMoveComparison.deltaPawnsMover <= -0.05
                            ? "worse"
                            : "equal"
                      } than played move`
                    : `${whatIf.playedMoveComparison.deltaWinPctMover >= 0 ? "+" : ""}${whatIf.playedMoveComparison.deltaWinPctMover.toFixed(1)}% Win probability vs played`}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-600 font-mono">
                  <span>
                    Played:{" "}
                    {formatEvalScore(
                      whatIf.playedMoveComparison.playedEvalWhite,
                      whatIf.playedMoveComparison.playedMateWhite,
                    )}
                  </span>
                  <span>→</span>
                  <span>
                    What-If:{" "}
                    {formatEvalScore(
                      whatIf.playedMoveComparison.whatIfEvalWhite,
                      whatIf.playedMoveComparison.whatIfMateWhite,
                    )}
                  </span>
                </div>
              </div>
            )}

            {whatIf.active && whatIf.moves.length > 0 && (
              <div className="rounded-xl bg-white/80 border border-slate-200 p-2.5 flex items-center flex-wrap gap-1.5 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-violet-600 mr-1">
                  Line:
                </span>
                {whatIf.moves.map((wm, idx) => (
                  <button
                    key={`${wm.uci}-${idx}`}
                    type="button"
                    onClick={() => onStepWhatIf(idx)}
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition ${
                      idx === whatIf.currentIndex
                        ? "bg-violet-600 text-white font-semibold"
                        : "bg-slate-100 text-slate-700 hover:bg-violet-100"
                    }`}
                  >
                    {wm.san}
                  </button>
                ))}
              </div>
            )}

            {/* 7-Piece Syzygy Endgame Tablebase (when <= 7 pieces remain & online) */}
            {pieceCount > 0 && pieceCount <= 7 && (
              <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-amber-900 inline-flex items-center gap-1.5">
                    <Crown size={13} className="text-amber-600" />
                    <span>Syzygy 7-Piece Tablebase ({pieceCount} pieces)</span>
                  </span>
                  {tablebaseLoading && (
                    <span className="font-mono text-[10px] text-amber-700">Querying…</span>
                  )}
                  {!isOnline && (
                    <span className="font-mono text-[10px] text-amber-800">Offline (SF Active)</span>
                  )}
                </div>
                {tablebase?.supported && tablebase.category && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="rounded-md bg-amber-900 text-white px-2 py-0.5 font-mono text-[11px] font-bold uppercase">
                        {tablebase.category.replace(/_/g, " ")}
                      </span>
                      {tablebase.dtz !== null && tablebase.dtz !== undefined && (
                        <span className="font-mono text-[11px] text-amber-900">
                          DTZ {Math.abs(tablebase.dtz)}
                        </span>
                      )}
                    </div>
                    {tablebase.topMoves && tablebase.topMoves.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {tablebase.topMoves.map((tm) => {
                          // Lichess Syzygy returns `tm.category` from the opponent's POV after `tm` is played.
                          const moverOutcome =
                            tm.category === "loss"
                              ? "W"
                              : tm.category === "win"
                                ? "L"
                                : tm.category === "draw"
                                  ? "D"
                                  : tm.category === "cursed-win" || tm.category === "cursed_win"
                                    ? "D"
                                    : tm.category === "blessed-loss" || tm.category === "blessed_loss"
                                      ? "D"
                                      : tm.category;
                          return (
                            <button
                              key={tm.uci}
                              type="button"
                              onClick={() => onPlayPvLine(currentFen, [tm.uci], 0)}
                              className="rounded px-2 py-0.5 font-mono text-[11px] bg-white hover:bg-amber-100 border border-amber-200 text-amber-950 transition"
                              title={`Play ${tm.san} (Mover outcome: ${moverOutcome}${tm.dtz !== null ? `, DTZ ${Math.abs(tm.dtz)}` : ""})`}
                            >
                              {tm.san}{" "}
                              <span
                                className={`text-[10px] font-bold ${
                                  moverOutcome === "W"
                                    ? "text-emerald-700"
                                    : moverOutcome === "L"
                                      ? "text-rose-700"
                                      : "text-amber-700"
                                }`}
                              >
                                {moverOutcome}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-white/85 border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Cpu
                    size={13}
                    className={
                      liveEvaluating || whatIf.liveEvaluating
                        ? "text-blue-600 animate-pulse"
                        : "text-slate-500"
                    }
                  />
                  <span>Top Engine Lines (MultiPV {displayedEval?.multiPV ?? 3})</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {displayedEval ? `Depth ${displayedEval.depth}` : "Idle"}
                </span>
              </div>

              {pvLines.length > 0 ? (
                <div className="space-y-2">
                  {pvLines.map((line) => {
                    const scoreStr = formatEvalScore(line.scoreCp, line.mate);
                    const whiteAhead = line.mate !== null ? line.mate > 0 : (line.scoreCp ?? 0) >= 0;
                    const winPct = sideWinPercent(
                      evalToWinPercent(line.scoreCp, line.mate),
                      perspective,
                    );
                    return (
                      <div
                        key={line.multipv}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-md px-2 py-0.5 font-mono text-xs font-bold ${
                              whiteAhead
                                ? "bg-white text-slate-900 border border-slate-300"
                                : "bg-slate-800 text-white"
                            }`}
                          >
                            {scoreStr}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            #{line.multipv} · {winPct.toFixed(0)}% win · {(line.nps / 1000).toFixed(0)}k n/s
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {line.pvSan.map((san, i) => (
                            <button
                              key={`${line.multipv}-${i}-${san}`}
                              type="button"
                              onClick={() => onPlayPvLine(currentFen, line.pvUci, i)}
                              className="rounded px-1.5 py-0.5 font-mono text-[11px] bg-white hover:bg-blue-50 hover:text-blue-700 border border-slate-200/80 text-slate-700 transition"
                              title="Play this engine line as a What-If branch"
                            >
                              {san}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-4 text-center">
                  {liveEvaluating || whatIf.liveEvaluating
                    ? "Calculating candidate lines..."
                    : "Drag or click any piece on the board to explore a What-If continuation live."}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-slate-100/70 border border-slate-200/70 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
              <strong>Tip:</strong> Drag any legal piece on the board to branch without overwriting
              the PGN. Green arrow = missed best move; violet arrow = your What-If move.
            </div>
          </div>
        )}

        {/* ==================== TAB 4: OFFLINE GAME LIBRARY ==================== */}
        {activeTab === "library" && (
          <LibraryPanel
            games={libraryGames}
            activeGameId={activeGameId}
            onOpenGame={onOpenLibraryGame}
            onToggleStar={onToggleLibraryStar}
            onUpdateNotesTags={onUpdateLibraryMeta}
            onDeleteGame={onDeleteLibraryGame}
            onImportJson={onImportLibraryJson}
            onSaveCurrentGame={onSaveCurrentGame}
            currentGameSaved={currentGameSaved}
          />
        )}
      </div>
    </div>
  );
}
