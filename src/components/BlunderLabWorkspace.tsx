"use client";

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Chess, type Square, type PieceSymbol } from "chess.js";
import Link from "next/link";
import {
  Flame,
  CheckCircle2,
  Lightbulb,
  Play,
  RotateCcw,
  Target,
  ArrowLeft,
  Eye,
  Swords,
} from "lucide-react";
import type { EngineSettings, EngineStatus, PositionEvaluation } from "@/lib/engine/types";
import type { GamePhase } from "@/lib/analysis/types";
import { CLASSIFICATION_META } from "@/lib/analysis/types";
import {
  ACTIVE_GAME_STORAGE_KEY,
  listSavedGames,
  markBlunderFixed,
  recordBlunderAttempt,
  type SavedGameRecord,
} from "@/lib/storage/gameLibrary";
import {
  countUnmasteredBlunders,
  extractBlunderItemsFromGames,
  type BlunderLabItem,
} from "@/lib/analysis/blunderExtractor";
import {
  evalToWinPercent,
  formatEvalScore,
  sideWinPercent,
  toExpectedPoints,
} from "@/lib/analysis/winProbability";
import {
  DEFAULT_USER_PREFS,
  loadUserPrefs,
  saveUserPrefs,
  type UserPreferences,
} from "@/lib/preferences/userPrefs";
import { playDrillSuccessSound, playMoveSound, unlockAudio } from "@/lib/audio/soundEngine";
import { cancelSpeech, formatSanToSpeech, speakCoaching } from "@/lib/audio/chessSpeech";
import { WasmStockfishClient } from "@/lib/engine/wasmClient";
import { HeaderBar } from "@/components/HeaderBar";
import { CoachTutorBar } from "@/components/CoachTutorBar";
import { ChessBoard, type BoardArrow } from "@/components/ChessBoard";
import { EvalBar } from "@/components/EvalBar";
import { ClassificationBadge } from "@/components/ClassificationBadge";
import { NumberOdometer, SquashToggle } from "@/components/MicroInteractions";

const WASM_STATUS: EngineStatus = {
  available: false,
  backend: "wasm",
  version: "Stockfish 19 Lite (WASM)",
  exePath: null,
  source: "browser-wasm",
  cpuModel: "Browser WebAssembly",
  logicalCores: 1,
  physicalCoresHint: 1,
  defaultThreads: 1,
  maxRecommendedThreads: 1,
  defaultHashMb: 64,
  running: false,
  busy: false,
  activeJob: null,
};

const MOTIF_TIPS: Record<string, string> = {
  "Hanging Piece": "Scan every attacked piece and verify defenders before committing.",
  "Allows Forced Mate": "Check enemy checks, queen/rook batteries, and king escape squares.",
  "Missed Forced Mate": "Look for forcing checks first when the opponent's king is exposed.",
  "Fork / Double Attack": "Watch out for knight jumps and queen/bishop forks hitting two targets.",
  "Pin / Skewer": "Check alignments between your king/queen and enemy sliders.",
  "Back-Rank Weakness": "Create luft (h3/h6) or guard the 1st/8th rank before trading heavy pieces.",
  "Exposed King": "Castle early and avoid pushing flank pawns around an uncastled king.",
  "Endgame Pawn/Rook Error": "Activate your king, place rooks behind passed pawns, and count pawn races.",
  "Missed Punish": "When your opponent slips, pause and look for immediate tactical refutations.",
};

export function BlunderLabWorkspace() {
  const [libraryGames, setLibraryGames] = useState<SavedGameRecord[]>([]);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [scope, setScope] = useState<"all" | "current">("all");
  const [classFilter, setClassFilter] = useState<"all" | "blunder" | "miss" | "mistake">("all");
  const [phaseFilter, setPhaseFilter] = useState<"all" | GamePhase>("all");
  const [colorFilter, setColorFilter] = useState<"all" | "w" | "b">("all");
  const [hideFixed, setHideFixed] = useState<boolean>(false);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [mode, setMode] = useState<"fix" | "compare">("fix");
  const [compareSide, setCompareSide] = useState<"blunder" | "best">("blunder");
  const [boardFen, setBoardFen] = useState<string>(new Chess().fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hintLevel, setHintLevel] = useState<0 | 1 | 2>(0);
  const [checkingMove, setCheckingMove] = useState<boolean>(false);
  const [drillSuccessKey, setDrillSuccessKey] = useState<string>("");
  const [drillFeedback, setDrillFeedback] = useState<{
    type: "success" | "try" | "hint";
    text: string;
  } | null>(null);
  const [evalSnapshot, setEvalSnapshot] = useState<{ scoreCp: number | null; mate: number | null }>({
    scoreCp: 0,
    mate: null,
  });

  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [settings, setSettings] = useState<EngineSettings>({
    threads: 2,
    hashMb: 128,
    reviewDepth: 16,
    exploreDepth: 14,
  });
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_USER_PREFS);
  const [isOnline, setIsOnline] = useState<boolean>(true);

  const wasmRef = useRef<WasmStockfishClient | null>(null);
  const animTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const clearTimers = useCallback(() => {
    for (const t of animTimersRef.current) clearTimeout(t);
    animTimersRef.current = [];
  }, []);

  const refreshLibrary = useCallback(async () => {
    const items = await listSavedGames();
    setLibraryGames(items);
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof window !== "undefined") {
      Promise.resolve().then(() => {
        if (!active) return;
        setPrefs(loadUserPrefs());
        setIsOnline(navigator.onLine);
        const savedId = window.localStorage.getItem(ACTIVE_GAME_STORAGE_KEY);
        if (savedId) setActiveGameId(savedId);
      });
      listSavedGames().then((items) => {
        if (active) setLibraryGames(items);
      });
      fetch("/api/engine/status", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : WASM_STATUS))
        .then((data: EngineStatus) => {
          if (active) setEngineStatus(data);
        })
        .catch(() => {
          if (active) setEngineStatus(WASM_STATUS);
        });
    }
    return () => {
      active = false;
      cancelSpeech();
      clearTimers();
      wasmRef.current?.dispose();
    };
  }, [clearTimers]);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUserPrefs(next);
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.boardTheme = prefs.boardTheme;
  }, [prefs.boardTheme]);

  const useNativeEngine = Boolean(
    isOnline && engineStatus?.backend === "native" && engineStatus?.available,
  );

  const allItems = useMemo(() => extractBlunderItemsFromGames(libraryGames), [libraryGames]);

  const scopedItems = useMemo(() => {
    if (scope === "current" && activeGameId) {
      const subset = allItems.filter((it) => it.gameId === activeGameId);
      if (subset.length > 0) return subset;
    }
    return allItems;
  }, [allItems, scope, activeGameId]);

  const filteredItems = useMemo(() => {
    return scopedItems.filter((it) => {
      if (classFilter !== "all" && it.classification !== classFilter) return false;
      if (phaseFilter !== "all" && it.phase !== phaseFilter) return false;
      if (colorFilter !== "all" && it.color !== colorFilter) return false;
      if (hideFixed && it.fixed) return false;
      return true;
    });
  }, [scopedItems, classFilter, phaseFilter, colorFilter, hideFixed]);

  const selectedItem: BlunderLabItem | null = useMemo(() => {
    if (filteredItems.length === 0) return null;
    return filteredItems.find((i) => i.key === selectedKey) ?? filteredItems[0];
  }, [filteredItems, selectedKey]);

  // Diagnostics summary across scoped items
  const diagnostics = useMemo(() => {
    const total = scopedItems.length;
    const fixed = scopedItems.filter((i) => i.fixed).length;
    const byPhase = { opening: 0, middlegame: 0, endgame: 0 };
    const motifMap = new Map<string, number>();

    for (const it of scopedItems) {
      byPhase[it.phase] += 1;
      motifMap.set(it.motif, (motifMap.get(it.motif) ?? 0) + 1);
    }
    const topMotifs = Array.from(motifMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return { total, fixed, byPhase, topMotifs };
  }, [scopedItems]);

  const unmasteredCount = useMemo(
    () => countUnmasteredBlunders(libraryGames),
    [libraryGames],
  );

  // Sync board whenever selected item changes
  const selectItem = useCallback(
    (item: BlunderLabItem) => {
      clearTimers();
      cancelSpeech();
      setSelectedKey(item.key);
      setMode("fix");
      setHintLevel(0);
      setDrillFeedback(null);
      setBoardFen(item.fenBefore);
      setLastMove(null);
      setEvalSnapshot({ scoreCp: item.evalBeforeCp, mate: item.mateBefore });
    },
    [clearTimers],
  );

  useEffect(() => {
    if (selectedItem && selectedItem.key !== selectedKey) {
      Promise.resolve().then(() => selectItem(selectedItem));
    }
  }, [selectedItem, selectedKey, selectItem]);

  // Animate Deep Compare ("Your Blunder + Refutation" OR "Best Continuation")
  const runCompareSequence = useCallback(
    (which: "blunder" | "best") => {
      if (!selectedItem) return;
      unlockAudio();
      clearTimers();
      setMode("compare");
      setCompareSide(which);
      setHintLevel(0);
      setDrillFeedback(null);

      const chess = new Chess(selectedItem.fenBefore);
      const sequence: Array<{
        fen: string;
        from: string;
        to: string;
        isCapture: boolean;
        isCheck: boolean;
        scoreCp: number | null;
        mate: number | null;
      }> = [];

      if (which === "blunder") {
        // First play the blunder itself, then up to 3 plies of opponent refutation
        const first = chess.move({
          from: selectedItem.uci.slice(0, 2) as Square,
          to: selectedItem.uci.slice(2, 4) as Square,
          promotion: selectedItem.uci.length > 4 ? (selectedItem.uci[4] as PieceSymbol) : undefined,
        });
        sequence.push({
          fen: chess.fen(),
          from: first.from,
          to: first.to,
          isCapture: Boolean(first.captured),
          isCheck: chess.isCheck(),
          scoreCp: selectedItem.evalAfterCp,
          mate: selectedItem.mateAfter,
        });
        for (let i = 0; i < Math.min(3, selectedItem.refutationPvUci.length); i++) {
          const u = selectedItem.refutationPvUci[i];
          try {
            const m = chess.move({
              from: u.slice(0, 2) as Square,
              to: u.slice(2, 4) as Square,
              promotion: u.length > 4 ? (u[4] as PieceSymbol) : undefined,
            });
            sequence.push({
              fen: chess.fen(),
              from: m.from,
              to: m.to,
              isCapture: Boolean(m.captured),
              isCheck: chess.isCheck(),
              scoreCp: selectedItem.evalAfterCp,
              mate: selectedItem.mateAfter,
            });
          } catch {
            break;
          }
        }
      } else {
        // Best continuation PV from fenBefore
        for (let i = 0; i < Math.min(4, selectedItem.bestPvUci.length); i++) {
          const u = selectedItem.bestPvUci[i];
          try {
            const m = chess.move({
              from: u.slice(0, 2) as Square,
              to: u.slice(2, 4) as Square,
              promotion: u.length > 4 ? (u[4] as PieceSymbol) : undefined,
            });
            sequence.push({
              fen: chess.fen(),
              from: m.from,
              to: m.to,
              isCapture: Boolean(m.captured),
              isCheck: chess.isCheck(),
              scoreCp: selectedItem.evalBeforeCp,
              mate: selectedItem.mateBefore,
            });
          } catch {
            break;
          }
        }
      }

      setBoardFen(selectedItem.fenBefore);
      setLastMove(null);
      setEvalSnapshot({ scoreCp: selectedItem.evalBeforeCp, mate: selectedItem.mateBefore });

      sequence.forEach((step, idx) => {
        const t = setTimeout(() => {
          setBoardFen(step.fen);
          setLastMove({ from: step.from, to: step.to });
          setEvalSnapshot({ scoreCp: step.scoreCp, mate: step.mate });
          playMoveSound(
            {
              isCapture: step.isCapture,
              isCheck: step.isCheck,
              classification: idx === 0 && which === "blunder" ? selectedItem.classification : idx === 0 ? "best" : undefined,
            },
            prefs.soundPack,
            prefs.volume,
            prefs.muted,
          );
        }, (idx + 1) * 620);
        animTimersRef.current.push(t);
      });
    },
    [selectedItem, clearTimers, prefs.soundPack, prefs.volume, prefs.muted],
  );

  // Interactive "Fix It" Retry Drill move handler
  const handleDrillMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      if (!selectedItem || mode !== "fix" || checkingMove) return false;
      unlockAudio();
      const chess = new Chess(selectedItem.fenBefore);
      let moved;
      try {
        moved = chess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!moved) return false;

      const uci = `${moved.from}${moved.to}${moved.promotion ?? ""}`;
      const newFen = chess.fen();
      setBoardFen(newFen);
      setLastMove({ from: moved.from, to: moved.to });

      playMoveSound(
        {
          isCapture: Boolean(moved.captured),
          isCastle: moved.san.startsWith("O-O"),
          isCheck: chess.isCheck() && !chess.isCheckmate(),
          isCheckmate: chess.isCheckmate(),
          isPromotion: Boolean(moved.promotion),
        },
        prefs.soundPack,
        prefs.volume,
        prefs.muted,
      );

      // Fast path: matches engine's #1 move directly!
      if (selectedItem.bestMoveUci && uci === selectedItem.bestMoveUci) {
        setDrillSuccessKey(`${selectedItem.key}:${Date.now()}`);
        setEvalSnapshot({ scoreCp: selectedItem.evalBeforeCp, mate: selectedItem.mateBefore });
        setDrillFeedback({
          type: "success",
          text: `${moved.san} is Stockfish's #1 choice! Blunder marked Fixed.`,
        });
        playDrillSuccessSound(prefs.soundPack, prefs.volume, prefs.muted);
        markBlunderFixed(selectedItem.gameId, selectedItem.ply).then(refreshLibrary);
        return true;
      }

      // If played the exact same blunder again
      if (uci === selectedItem.uci) {
        setEvalSnapshot({ scoreCp: selectedItem.evalAfterCp, mate: selectedItem.mateAfter });
        setDrillFeedback({
          type: "try",
          text: `That's the original ${selectedItem.classification}! Try a different candidate move.`,
        });
        recordBlunderAttempt(selectedItem.gameId, selectedItem.ply).then(refreshLibrary);
        const t = setTimeout(() => {
          setBoardFen(selectedItem.fenBefore);
          setLastMove(null);
        }, 750);
        animTimersRef.current.push(t);
        return true;
      }

      // Evaluate alternative candidate move with Stockfish (native explore or WASM)
      setCheckingMove(true);
      const evaluateCandidate = async () => {
        let ev: PositionEvaluation | null = null;
        try {
          if (!useNativeEngine) {
            if (!wasmRef.current) wasmRef.current = new WasmStockfishClient();
            ev = await wasmRef.current.evaluate(newFen, selectedItem.ply, 12, 1);
          } else {
            const res = await fetch("/api/engine/explore", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fen: newFen,
                ply: selectedItem.ply,
                depth: 13,
                multiPV: 1,
                threads: settings.threads,
                hashMb: settings.hashMb,
              }),
            });
            if (res.ok && res.body) {
              const reader = res.body.getReader();
              const dec = new TextDecoder();
              let buf = "";
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                for (const frame of buf.split("\n\n")) {
                  const l = frame.trim();
                  if (l.startsWith("data:")) {
                    const parsed = JSON.parse(l.slice(5).trim());
                    if (parsed.type === "update" && parsed.isFinal) {
                      ev = parsed.evaluation as PositionEvaluation;
                    }
                  }
                }
              }
            }
          }
        } catch {
          // ignore
        } finally {
          setCheckingMove(false);
        }

        if (!ev) {
          setBoardFen(selectedItem.fenBefore);
          setLastMove(null);
          return;
        }

        setEvalSnapshot({ scoreCp: ev.scoreCp, mate: ev.mate });
        const bestWin = sideWinPercent(
          evalToWinPercent(selectedItem.evalBeforeCp, selectedItem.mateBefore),
          selectedItem.color,
        );
        const blunderWin = sideWinPercent(
          evalToWinPercent(selectedItem.evalAfterCp, selectedItem.mateAfter),
          selectedItem.color,
        );
        const tryWin = sideWinPercent(evalToWinPercent(ev.scoreCp, ev.mate), selectedItem.color);
        const epLoss = Math.max(0, toExpectedPoints(bestWin) - toExpectedPoints(tryWin));

        if (epLoss <= 0.035 && tryWin > blunderWin + 4) {
          setDrillSuccessKey(`${selectedItem.key}:${Date.now()}`);
          setDrillFeedback({
            type: "success",
            text: `${moved.san} holds cleanly (${formatEvalScore(ev.scoreCp, ev.mate)})! Marked Fixed.`,
          });
          playDrillSuccessSound(prefs.soundPack, prefs.volume, prefs.muted);
          await markBlunderFixed(selectedItem.gameId, selectedItem.ply);
          await refreshLibrary();
        } else {
          setDrillFeedback({
            type: "try",
            text: `${moved.san} gives ${formatEvalScore(ev.scoreCp, ev.mate)}. There's an even stronger move—try again or use a Hint!`,
          });
          await recordBlunderAttempt(selectedItem.gameId, selectedItem.ply);
          await refreshLibrary();
          const t = setTimeout(() => {
            setBoardFen(selectedItem.fenBefore);
            setLastMove(null);
            setEvalSnapshot({ scoreCp: selectedItem.evalBeforeCp, mate: selectedItem.mateBefore });
          }, 900);
          animTimersRef.current.push(t);
        }
      };

      evaluateCandidate();
      return true;
    },
    [
      selectedItem,
      mode,
      checkingMove,
      useNativeEngine,
      settings.threads,
      settings.hashMb,
      prefs.soundPack,
      prefs.volume,
      prefs.muted,
      refreshLibrary,
    ],
  );

  const highlightSquares = useMemo(() => {
    if (!selectedItem || mode !== "fix" || hintLevel < 1 || !selectedItem.bestMoveUci) return [];
    return [selectedItem.bestMoveUci.slice(0, 2)];
  }, [selectedItem, mode, hintLevel]);

  const drillArrows = useMemo<BoardArrow[]>(() => {
    if (!selectedItem) return [];
    if (mode === "fix" && hintLevel >= 2 && selectedItem.bestMoveUci) {
      return [
        {
          from: selectedItem.bestMoveUci.slice(0, 2),
          to: selectedItem.bestMoveUci.slice(2, 4),
          color: "#16a34a",
          opacity: 0.9,
        },
      ];
    }
    return [];
  }, [selectedItem, mode, hintLevel]);

  const triggerHint = () => {
    if (!selectedItem) return;
    setMode("fix");
    setBoardFen(selectedItem.fenBefore);
    setLastMove(null);
    const nextLevel = hintLevel === 0 ? 1 : 2;
    setHintLevel(nextLevel);
    if (nextLevel === 1 && selectedItem.bestMoveUci) {
      setDrillFeedback({
        type: "hint",
        text: `Hint 1: Look closely at moving the piece on ${selectedItem.bestMoveUci.slice(0, 2).toUpperCase()}.`,
      });
    } else if (selectedItem.bestMoveSan) {
      setDrillFeedback({
        type: "hint",
        text: `Hint 2: ${selectedItem.bestMoveSan} is Stockfish's best move (${selectedItem.motif}).`,
      });
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col">
      <HeaderBar
        activeRoute="blunders"
        unmasteredBlundersCount={unmasteredCount}
        engineStatus={engineStatus}
        settings={settings}
        onChangeSettings={(p) => setSettings((prev) => ({ ...prev, ...p }))}
        prefs={prefs}
        onChangePrefs={updatePrefs}
        isOnline={isOnline}
      />

      <main className="flex-1 min-h-0 lg:h-[calc(100vh-56px)] lg:overflow-hidden max-w-[1440px] w-full mx-auto px-3 sm:px-5 pb-3 pt-1 grid grid-cols-1 lg:grid-cols-[minmax(360px,0.92fr)_minmax(0,1.08fr)] gap-4 items-stretch">
        {/* LEFT COLUMN: Diagnostic Breakdown + Filterable Blunder List */}
        <section className="glass-panel rounded-2xl flex flex-col min-h-[420px] lg:min-h-0 overflow-hidden">
          <div className="shrink-0 p-3.5 border-b border-slate-200/70 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame size={16} className="text-rose-500" />
                <h2 className="text-sm font-bold text-slate-900">Blunder Lab</h2>
              </div>
              <div className="inline-flex rounded-xl bg-slate-200/65 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    scope === "all" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  All Saved ({allItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope("current")}
                  disabled={!activeGameId}
                  className={`px-2.5 py-1 rounded-lg transition disabled:opacity-40 ${
                    scope === "current" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
                  }`}
                >
                  Current Game
                </button>
              </div>
            </div>

            {/* Diagnostic Breakdown: Mastery + Phase Bars + Motifs */}
            <div className="rounded-xl bg-white/80 border border-slate-200/80 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Target size={13} className="text-teal-600" />
                  <span>Where Did You Go Wrong?</span>
                </span>
                <span className="font-mono text-[11px] font-bold text-teal-700 inline-flex items-center gap-1">
                  <NumberOdometer value={String(diagnostics.fixed)} /> /{" "}
                  <NumberOdometer value={String(diagnostics.total)} /> Fixed
                </span>
              </div>

              {/* Mastery progress bar */}
              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-[width] duration-300"
                  style={{
                    width: `${
                      diagnostics.total > 0
                        ? Math.round((diagnostics.fixed / diagnostics.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>

              {/* Phase distribution */}
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                {(["opening", "middlegame", "endgame"] as const).map((ph) => {
                  const cnt = diagnostics.byPhase[ph];
                  const pct = diagnostics.total > 0 ? Math.round((cnt / diagnostics.total) * 100) : 0;
                  return (
                    <button
                      key={ph}
                      type="button"
                      onClick={() => setPhaseFilter((cur) => (cur === ph ? "all" : ph))}
                      className={`rounded-lg border px-2 py-1 text-left transition ${
                        phaseFilter === ph
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-white"
                      }`}
                    >
                      <div className="capitalize font-semibold">{ph}</div>
                      <div className="font-mono text-[10px] opacity-80">
                        {cnt} ({pct}%)
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Top recurring motifs */}
              {diagnostics.topMotifs.length > 0 && (
                <div className="space-y-1">
                  <div className="flex flex-wrap gap-1">
                    {diagnostics.topMotifs.map(([motif, cnt]) => (
                      <span
                        key={motif}
                        title={MOTIF_TIPS[motif] || motif}
                        className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200/80 px-2 py-0.5 text-[10px] font-semibold text-rose-800"
                      >
                        <span>{motif}</span>
                        <span className="font-mono text-rose-600">×{cnt}</span>
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    <strong>Focus Tip:</strong>{" "}
                    {MOTIF_TIPS[diagnostics.topMotifs[0][0]] ||
                      "Check forcing captures and checks before playing."}
                  </p>
                </div>
              )}
            </div>

            {/* Filters */}
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                {(["all", "blunder", "miss", "mistake"] as const).map((cf) => (
                  <button
                    key={cf}
                    type="button"
                    onClick={() => setClassFilter(cf)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition ${
                      classFilter === cf
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white/80 text-slate-600 border-slate-200 hover:bg-white"
                    }`}
                  >
                    {cf === "all" ? "All" : CLASSIFICATION_META[cf].label}
                  </button>
                ))}
                <select
                  value={colorFilter}
                  onChange={(e) => setColorFilter(e.target.value as "all" | "w" | "b")}
                  className="rounded-lg border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
                  aria-label="Filter by player color"
                >
                  <option value="all">Both Sides</option>
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
              </div>
              <SquashToggle
                checked={hideFixed}
                onChange={() => setHideFixed((h) => !h)}
                label="Hide Fixed"
              />
            </div>
          </div>

          {/* Scrollable Blunder List (preserves scroll position across visits) */}
          <div
            onScroll={(e) => {
              try {
                window.sessionStorage.setItem(
                  "chessley_scroll_blunders",
                  String(e.currentTarget.scrollTop),
                );
              } catch {
                // Ignore storage errors
              }
            }}
            ref={(el) => {
              if (!el || el.dataset.restored) return;
              el.dataset.restored = "1";
              try {
                const y = window.sessionStorage.getItem("chessley_scroll_blunders");
                if (y) el.scrollTop = Number(y) || 0;
              } catch {
                // Ignore storage errors
              }
            }}
            className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2"
          >
            {filteredItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-6 text-center space-y-2">
                <CheckCircle2 size={24} className="mx-auto text-emerald-500" />
                <div className="text-xs font-bold text-slate-800">
                  {allItems.length === 0
                    ? "No analyzed mistakes saved yet"
                    : "No blunders match these filters"}
                </div>
                <p className="max-w-[65ch] mx-auto text-[11px] text-slate-600">
                  {allItems.length === 0
                    ? "Analyze a game in the Analyzer first — mistakes and blunders auto-populate here!"
                    : "Clear a filter pill or show fixed blunders to keep drilling."}
                </p>
                {allItems.length === 0 ? (
                  <Link
                    href="/"
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <ArrowLeft size={12} />
                    <span>Go to Analyzer</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setClassFilter("all");
                      setPhaseFilter("all");
                      setColorFilter("all");
                      setHideFixed(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold transition"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            ) : (
              filteredItems.map((it, idx) => {
                const isSelected = selectedItem?.key === it.key;
                return (
                  <button
                    key={it.key}
                    type="button"
                    onClick={() => selectItem(it)}
                    style={{ animationDelay: `${Math.min(idx, 8) * 30}ms` }}
                    className={`animate-stagger-in card-interactive w-full text-left rounded-2xl border p-2.5 space-y-1.5 transition ${
                      isSelected
                        ? "bg-blue-50/75 border-blue-300 shadow-xs"
                        : "bg-white/85 border-slate-200/80 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ClassificationBadge classification={it.classification} size="xs" />
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {it.moveNumber}
                          {it.color === "b" ? "..." : "."} {it.san}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">
                          vs {it.opponentLabel}
                        </span>
                      </div>
                      {it.fixed ? (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2 py-0.5 text-[10px] font-bold shrink-0">
                          Fixed ✓
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 text-[10px] font-semibold shrink-0">
                          Retry
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[10px] flex-wrap">
                      <span className="font-mono rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                        {formatEvalScore(it.evalBeforeCp, it.mateBefore)} →{" "}
                        {formatEvalScore(it.evalAfterCp, it.mateAfter)}
                      </span>
                      <span className="capitalize rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600">
                        {it.phase}
                      </span>
                      <span className="rounded bg-rose-50 border border-rose-200/70 px-1.5 py-0.5 font-semibold text-rose-700">
                        {it.motif}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Interactive Blunder Repair Studio */}
        <section className="flex flex-col justify-center gap-1.5 min-h-0 min-w-0 w-full max-w-[660px] mx-auto lg:mx-0">
          {selectedItem ? (
            <div
              className="flex flex-col gap-1.5 mx-auto w-full min-w-0"
              style={{ maxWidth: "min(100%, calc(100vh - 254px + 42px))" }}
            >
              <CoachTutorBar
                move={null}
                mood={prefs.coachMood}
                onChangeMood={(coachMood) => updatePrefs({ coachMood })}
                isStart={false}
                gameSummaryLabel={
                  mode === "fix"
                    ? `${selectedItem.color === "w" ? "White" : "Black"} to move — find a better move than ${selectedItem.san}!`
                    : compareSide === "blunder"
                      ? `Refutation after ${selectedItem.san} (${selectedItem.motif})`
                      : `Best continuation: ${selectedItem.bestMoveSan ?? ""}`
                }
                voiceDictation={prefs.voiceDictation}
                onToggleVoiceDictation={() => {
                  if (prefs.voiceDictation) cancelSpeech();
                  updatePrefs({ voiceDictation: !prefs.voiceDictation });
                }}
                onSpeakNow={() => {
                  unlockAudio();
                  const msg = drillFeedback
                    ? drillFeedback.text
                    : `${formatSanToSpeech(selectedItem.san)} was a ${selectedItem.classification}. ${selectedItem.explanation}`;
                  speakCoaching(msg);
                }}
                drillFeedback={
                  drillFeedback ?? {
                    type: "hint",
                    text:
                      mode === "fix"
                        ? `${selectedItem.color === "w" ? "White" : "Black"} to play: beat ${selectedItem.moveNumber}${selectedItem.color === "b" ? "..." : "."} ${selectedItem.san} (${selectedItem.motif}).`
                        : selectedItem.explanation,
                  }
                }
              />

              <div className="flex items-center justify-between h-6 px-0.5 pl-[42px] text-xs">
                <span className="font-bold text-slate-800 truncate">
                  {selectedItem.gameTitle}
                </span>
                <span className="font-mono text-[11px] text-slate-600 whitespace-nowrap">
                  {checkingMove ? "Checking with Stockfish…" : mode === "fix" ? "Fix It Drill" : "Deep Compare"}
                </span>
              </div>

              <div className="flex gap-2.5 items-stretch">
                <EvalBar
                  scoreCp={evalSnapshot.scoreCp}
                  mate={evalSnapshot.mate}
                  flipped={selectedItem.color === "b"}
                  isAnalyzing={checkingMove}
                />
                <div
                  className="flex-1 min-w-0"
                  style={{ maxWidth: "min(100%, calc(100vh - 254px))" }}
                >
                  <ChessBoard
                    fen={boardFen}
                    flipped={selectedItem.color === "b"}
                    interactive={mode === "fix" && !checkingMove}
                    lastMove={lastMove}
                    arrows={drillArrows}
                    highlightSquares={highlightSquares}
                    animationsEnabled={prefs.animationsEnabled}
                    celebrationTriggerKey={drillSuccessKey}
                    badge={
                      drillSuccessKey && lastMove
                        ? { square: lastMove.to, classification: "brilliant" }
                        : null
                    }
                    onMove={handleDrillMove}
                  />
                </div>
              </div>

              {/* Drill & Deep Compare Controls */}
              <div className="ml-[42px] flex items-center justify-between gap-2 flex-wrap glass-panel rounded-xl px-2.5 py-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      clearTimers();
                      setMode("fix");
                      setBoardFen(selectedItem.fenBefore);
                      setLastMove(null);
                      setDrillFeedback(null);
                      setEvalSnapshot({
                        scoreCp: selectedItem.evalBeforeCp,
                        mate: selectedItem.mateBefore,
                      });
                    }}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 border transition-colors ${
                      mode === "fix"
                        ? "bg-slate-900 text-white border-slate-900 shadow-tinted-dark"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <RotateCcw size={12} />
                    <span>Fix It</span>
                  </button>

                  <button
                    type="button"
                    onClick={triggerHint}
                    className="h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-colors"
                  >
                    <Lightbulb size={12} />
                    <span>{hintLevel === 0 ? "Hint 1" : "Hint 2"}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => runCompareSequence("blunder")}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 border transition-colors ${
                      mode === "compare" && compareSide === "blunder"
                        ? "bg-rose-600 text-white border-rose-600 shadow-tinted-rose"
                        : "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100"
                    }`}
                  >
                    <Swords size={12} />
                    <span>Your Blunder</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runCompareSequence("best")}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 border transition-colors ${
                      mode === "compare" && compareSide === "best"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-tinted-emerald"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                    }`}
                  >
                    <Play size={12} />
                    <span>Best Line</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
              <Eye size={28} className="mx-auto text-slate-400" />
              <div className="text-sm font-bold text-slate-800">Select a Mistake to Drill</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Pick any blunder, miss, or mistake from the left panel to replay the exact
                pre-move position and practice finding Stockfish&apos;s winning continuation.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
