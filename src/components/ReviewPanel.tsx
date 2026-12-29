"use client";

import React, { useState } from "react";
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
import type { SavedGameRecord } from "@/lib/storage/gameLibrary";
import { ClassificationBadge } from "@/components/ClassificationBadge";
import { AdvantageGraph } from "@/components/AdvantageGraph";
import { LibraryPanel } from "@/components/LibraryPanel";
import { formatEvalScore, evalToWinPercent, sideWinPercent } from "@/lib/analysis/winProbability";
import { accuracyToStatusColor } from "@/lib/analysis/accuracy";

export interface WhatIfState {
  active: boolean;
  anchorPly: number;
  moves: Array<{ san: string; uci: string; fenAfter: string; from: string; to: string }>;
  currentIndex: number; // -1 = anchor, 0..len-1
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
  analysisProgress: { done: number; total: number } | null;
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
}: ReviewPanelProps) {
  const [showAllClasses, setShowAllClasses] = useState(false);
  const [reportColor, setReportColor] = useState<"w" | "b">(perspective);

  const activeMove = analyzedMoves.get(currentPly) ?? null;
  const displayedEval = whatIf.active ? whatIf.liveEval : liveEval ?? evalMap.get(currentPly) ?? null;
  const pvLines: EngineLine[] = displayedEval?.lines ?? activeMove?.pvLinesAfter ?? [];

  const visibleClassifications = showAllClasses
    ? CLASSIFICATION_ORDER
    : CLASSIFICATION_ORDER.filter((c) => CLASSIFICATION_META[c].primary || c === "tricky");

  // Group main game moves into pairs (1. e4 e5)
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
        <div className="px-4 py-2.5 bg-violet-50/95 border-b border-violet-200 flex items-center justify-between gap-2">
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

      {/* Tab Bar (sticky above scrolling body) */}
      <div className="shrink-0 px-3 pt-2.5 pb-2 border-b border-slate-200/70">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-200/55">
          {(
            [
              { id: "review", label: "Review", icon: Award },
              { id: "moves", label: "Moves", icon: List },
              { id: "engine", label: whatIf.active ? "What-If" : "Engine", icon: Cpu },
              { id: "library", label: "Library", icon: Library, count: libraryGames.length },
            ] as Array<{ id: "review" | "moves" | "engine" | "library"; label: string; icon: typeof Award; count?: number }>
          ).map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-semibold transition ${
                activeTab === id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon size={13} />
              <span>{label}</span>
              {typeof count === "number" && count > 0 && (
                <span className="rounded-full bg-slate-900/10 text-slate-700 px-1.5 text-[9px] font-mono leading-tight">
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Content (scrolls internally beneath sticky tabs) */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
        {/* ==================== TAB 1: REVIEW & COACHING ==================== */}
        {activeTab === "review" && (
          <>
            {/* Persistent Fixed-Height Move Coach Card (ZERO layout jump on every ply!) */}
            {(() => {
              const isStart = currentPly === 0 && !whatIf.active;
              const isFinalCheckmate =
                !whatIf.active &&
                activeMove?.coaching?.motif === "Checkmate";
              const note = activeMove?.coaching;
              const cardBg = isStart
                ? "bg-slate-50/90 border-slate-200/80"
                : activeMove
                  ? `${CLASSIFICATION_META[activeMove.classification].bgClass} ${CLASSIFICATION_META[activeMove.classification].borderClass}`
                  : "bg-slate-50/90 border-slate-200/80";

              return (
                <div
                  className={`rounded-2xl border p-3 min-h-[96px] flex flex-col justify-between transition-colors ${cardBg}`}
                >
                  <div className="flex items-start gap-2.5">
                    {activeMove ? (
                      <ClassificationBadge
                        classification={activeMove.classification}
                        size="md"
                        className="mt-0.5"
                      />
                    ) : (
                      <span className="inline-flex items-center justify-center rounded-full w-6 h-6 bg-slate-900 text-white text-[11px] font-bold shrink-0 mt-0.5">
                        ♞
                      </span>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {isStart
                            ? "Starting Position"
                            : note?.headline ||
                              `${activeMove?.moveNumber}${activeMove?.color === "b" ? "..." : "."} ${activeMove?.san}`}
                        </div>
                        {isFinalCheckmate && (
                          <span className="rounded-full bg-slate-900 text-white px-2 py-0.5 text-[10px] font-bold shrink-0">
                            {game.result !== "*" ? game.result : "1-0"} · Checkmate
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-medium text-slate-500">
                        {isStart
                          ? opening
                            ? `${opening.eco} · ${opening.name}`
                            : `${game.white} vs ${game.black} · ${game.moves.length} plies`
                          : activeMove
                            ? `${note?.motif || "Move Analysis"} · Accuracy ${activeMove.accuracy.toFixed(0)}%`
                            : "Run analysis to classify moves"}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-snug line-clamp-2 mt-1.5">
                    {isStart
                      ? "Use arrow keys or Play to step through the game. Toggle Show Best Move in the playback bar to inspect missed moves."
                      : note?.explanation ||
                        "Click Analyze to evaluate this position with Stockfish 19."}
                  </p>
                </div>
              );
            })()}

            {/* Progressive Analysis Banner */}
            {isAnalyzing && analysisProgress && (
              <div className="rounded-xl bg-blue-50/90 border border-blue-200 px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-blue-800">
                <span className="flex items-center gap-2">
                  <Activity size={13} className="animate-pulse text-blue-600" />
                  <span className="font-medium tabular-nums">
                    Streaming Stockfish… {analysisProgress.done}/{analysisProgress.total}
                  </span>
                </span>
                <span className="font-mono text-[11px] font-semibold">
                  {Math.round((analysisProgress.done / Math.max(1, analysisProgress.total)) * 100)}%
                </span>
              </div>
            )}

            {/* Opening Pill (compact, sits cleanly under fixed-height Coach Card) */}
            {opening && (
              <div className="rounded-xl bg-amber-50/75 border border-amber-200/80 px-3 py-1.5 flex items-center gap-2 text-[11px] text-amber-900">
                <BookOpen size={13} className="text-amber-700 shrink-0" />
                <span className="font-mono font-bold text-amber-800">{opening.eco}</span>
                <span className="truncate font-medium">{opening.name}</span>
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
                      {summary.whiteAccuracy.toFixed(1)}%
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      <span>Est. Elo</span>
                      <span className="font-mono text-slate-900">{summary.whiteGameRating}</span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-slate-900 text-white border border-slate-800 p-3 text-center space-y-1 shadow-xs">
                    <div className="text-[11px] font-semibold text-slate-300 truncate flex items-center justify-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-700 border border-slate-500 inline-block" />
                      <span>{game.black}</span>
                    </div>
                    <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
                      {summary.blackAccuracy.toFixed(1)}%
                    </div>
                    <div className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-200">
                      <span>Est. Elo</span>
                      <span className="font-mono text-white">{summary.blackGameRating}</span>
                    </div>
                  </div>
                </div>

                {/* Phase Ratings */}
                <div className="rounded-2xl bg-white/80 border border-slate-200/80 p-3 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Game Phase Ratings
                  </div>
                  <div className="space-y-1.5">
                    {summary.phases.map((p) => (
                      <div
                        key={p.phase}
                        className="flex items-center justify-between text-xs py-1 px-2 rounded-lg hover:bg-slate-100/70 transition cursor-pointer"
                        onClick={() => p.present && onSelectPly(p.startPly)}
                        title={p.present ? `Jump to ${p.label} (ply ${p.startPly})` : "Not reached"}
                      >
                        <div className="flex items-center gap-2 min-w-[110px]">
                          <span className="font-semibold text-slate-800">{p.label}</span>
                          {!p.present && (
                            <span className="text-[10px] text-slate-400">N/A</span>
                          )}
                        </div>
                        {p.present ? (
                          <div className="flex items-center gap-4">
                            <div className="flex items-center gap-1.5 w-24 justify-end">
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
                            <div className="flex items-center gap-1.5 w-24 justify-end">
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
                          <span className="text-[11px] text-slate-400">—</span>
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
                    {summary.takeaways[reportColor].map((t) => {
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
                          className="w-full text-left rounded-xl border border-slate-200/70 bg-slate-50/70 hover:bg-white p-2.5 flex items-start gap-2 transition disabled:cursor-default"
                        >
                          {icon}
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-600">
                                {t.area}
                              </span>
                              <span className="truncate">{t.title}</span>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-snug">{t.detail}</p>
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
                  Ready for Stockfish Review
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Analyze this game to unlock all 11 Classification V2 badges, Win%-based accuracy,
                  phase ratings, and your top 3 improvement takeaways.
                </p>
              </div>
            )}
          </>
        )}

        {/* ==================== TAB 2: MOVES & ADVANTAGE GRAPH ==================== */}
        {activeTab === "moves" && (
          <div className="flex flex-col h-full gap-3">
            {/* Scrollable Move Table */}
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

                      {/* Sub-variation pills anchored after this move pair */}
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

            {/* Interactive Advantage Graph pinned underneath */}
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
            {/* Impact Comparison Card during What-If */}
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

            {/* What-If breadcrumb trail */}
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

            {/* Live MultiPV = 3 Lines */}
            <div className="rounded-2xl bg-white/85 border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Cpu size={13} className={liveEvaluating || whatIf.liveEvaluating ? "text-blue-600 animate-pulse" : "text-slate-500"} />
                  <span>Top Engine Lines (MultiPV 3)</span>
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
              the PGN. Green arrow = Stockfish&apos;s best move; violet arrow = your What-If move.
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
