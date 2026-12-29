"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Chess, type Square, type PieceSymbol } from "chess.js";
import type { EngineSettings, EngineStatus, PositionEvaluation } from "@/lib/engine/types";
import { parsePgn, computeCapturedMaterial, uciToSan, type ParsedGame } from "@/lib/chess/pgn";
import { SAMPLE_GAMES } from "@/lib/chess/sampleGames";
import { buildProgressiveReview } from "@/lib/analysis/reviewBuilder";
import {
  ANALYSIS_VERSION,
  deleteSavedGame,
  importLibraryJson,
  listSavedGames,
  normalizePgnId,
  saveGameRecord,
  saveUnanalyzedGame,
  updateGameMeta,
  upsertAnalyzedGame,
  type GameSource,
  type SavedGameRecord,
} from "@/lib/storage/gameLibrary";
import { evalToWinPercent, sideWinPercent, toExpectedPoints } from "@/lib/analysis/winProbability";
import { WasmStockfishClient } from "@/lib/engine/wasmClient";
import type { MoveClassification } from "@/lib/analysis/types";
import { HeaderBar } from "@/components/HeaderBar";
import { ChessBoard, type BoardArrow } from "@/components/ChessBoard";
import { EvalBar } from "@/components/EvalBar";
import { PlaybackControls } from "@/components/PlaybackControls";
import { ImportModal } from "@/components/ImportModal";
import { ReviewPanel, type WhatIfState } from "@/components/ReviewPanel";
import { MagneticButton } from "@/components/MicroInteractions";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const INITIAL_WHAT_IF: WhatIfState = {
  active: false,
  anchorPly: 0,
  moves: [],
  currentIndex: -1,
  liveEval: null,
  liveEvaluating: false,
  playedMoveComparison: null,
};

function quickClassifyDelta(epLoss: number): MoveClassification {
  if (epLoss <= 0.003) return "best";
  if (epLoss <= 0.02) return "excellent";
  if (epLoss <= 0.05) return "good";
  if (epLoss <= 0.10) return "inaccuracy";
  if (epLoss <= 0.20) return "mistake";
  return "blunder";
}

function MaterialStrip({
  missing,
  colorOfMissing,
  advantage,
}: {
  missing: PieceSymbol[];
  colorOfMissing: "w" | "b";
  advantage: number;
}) {
  return (
    <div className="flex items-center gap-0.5 h-4">
      {missing.slice(0, 12).map((p, i) => (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          key={`${p}-${i}`}
          src={`/pieces/${colorOfMissing}${p.toUpperCase()}.svg`}
          alt=""
          className="w-3.5 h-3.5 opacity-80"
        />
      ))}
      {advantage > 0 && (
        <span className="ml-1 font-mono text-[10px] font-bold text-slate-500">+{advantage}</span>
      )}
    </div>
  );
}

const WASM_FALLBACK_STATUS: EngineStatus = {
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

export function ChessleyWorkspace() {
  const [game, setGame] = useState<ParsedGame>(() => parsePgn(SAMPLE_GAMES[0].pgn));
  const [gameSource, setGameSource] = useState<GameSource>("pgn");
  const [currentPly, setCurrentPly] = useState<number>(0);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);
  const [showNextHint, setShowNextHint] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"review" | "moves" | "engine" | "library">("review");
  const [importOpen, setImportOpen] = useState<boolean>(false);

  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [settings, setSettings] = useState<EngineSettings>({
    threads: 2,
    hashMb: 128,
    reviewDepth: 16,
    exploreDepth: 15,
  });

  // PWA & network state
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Offline Game Library state (unified IndexedDB `chessley-db`)
  const [libraryGames, setLibraryGames] = useState<SavedGameRecord[]>([]);
  const [undoDeleted, setUndoDeleted] = useState<SavedGameRecord | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Progressive evaluation map (updates live as SSE / WASM streams!)
  const [evalMap, setEvalMap] = useState<Map<number, PositionEvaluation>>(() => new Map());
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<{ done: number; total: number } | null>(null);
  const [loadedFromCache, setLoadedFromCache] = useState<boolean>(false);
  const [loadedAnalysisDepth, setLoadedAnalysisDepth] = useState<number | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Live exploration & What-If state
  const [whatIf, setWhatIf] = useState<WhatIfState>(INITIAL_WHAT_IF);
  const [liveEval, setLiveEval] = useState<PositionEvaluation | null>(null);
  const [liveEvaluating, setLiveEvaluating] = useState<boolean>(false);

  const analyzeAbortRef = useRef<AbortController | null>(null);
  const exploreAbortRef = useRef<AbortController | null>(null);
  const exploreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasmRef = useRef<WasmStockfishClient | null>(null);

  const activeGameId = useMemo(() => normalizePgnId(game.pgn), [game.pgn]);
  const currentGameSaved = useMemo(
    () => libraryGames.some((r) => r.id === activeGameId),
    [libraryGames, activeGameId],
  );

  const refreshLibrary = useCallback(async () => {
    const items = await listSavedGames();
    setLibraryGames(items);
  }, []);

  const fetchEngineStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/engine/status", { cache: "no-store" });
      if (!res.ok) {
        setEngineStatus(WASM_FALLBACK_STATUS);
        return;
      }
      const data = (await res.json()) as EngineStatus;
      setEngineStatus(data);
      if (data.backend === "native" && data.available) {
        setSettings((prev) => ({
          ...prev,
          threads: Math.min(data.maxRecommendedThreads || 4, prev.threads || data.defaultThreads || 2),
        }));
      }
    } catch {
      // Offline / unreachable server -> silently switch to bundled WASM
      setEngineStatus(WASM_FALLBACK_STATUS);
    }
  }, []);

  // Register Service Worker, listen for PWA install prompt, online/offline, load Library & engine status
  useEffect(() => {
    let active = true;

    if (typeof window !== "undefined") {
      // Service Worker registration for offline PWA
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {
          // ignore SW registration failure in restricted environments
        });
      }

      const handleOnline = () => setIsOnline(true);
      const handleOffline = () => setIsOnline(false);
      window.addEventListener("online", handleOnline);
      window.addEventListener("offline", handleOffline);

      const handleInstallPrompt = (e: Event) => {
        e.preventDefault();
        setInstallPrompt(e as BeforeInstallPromptEvent);
      };
      window.addEventListener("beforeinstallprompt", handleInstallPrompt);
      window.addEventListener("appinstalled", () => setInstallPrompt(null));

      // Defer initial state reads asynchronously
      Promise.resolve().then(() => {
        if (!active) return;
        setIsOnline(navigator.onLine);
      });

      // Load saved library
      listSavedGames().then((items) => {
        if (active) setLibraryGames(items);
      });

      // Detect dual-mode engine status
      fetch("/api/engine/status", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : WASM_FALLBACK_STATUS))
        .then((data: EngineStatus) => {
          if (!active) return;
          setEngineStatus(data);
          if (data.backend === "native" && data.available) {
            setSettings((prev) => ({
              ...prev,
              threads: Math.min(data.maxRecommendedThreads || 4, prev.threads || data.defaultThreads || 2),
            }));
          }
        })
        .catch(() => {
          if (active) setEngineStatus(WASM_FALLBACK_STATUS);
        });

      return () => {
        active = false;
        window.removeEventListener("online", handleOnline);
        window.removeEventListener("offline", handleOffline);
        window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      };
    }
    return undefined;
  }, []);

  // Immediate cleanup on tab close / hide — zero lingering Stockfish processes!
  useEffect(() => {
    const handleUnload = () => {
      analyzeAbortRef.current?.abort();
      exploreAbortRef.current?.abort();
      wasmRef.current?.dispose();
      if (engineStatus?.backend === "native" && engineStatus.available) {
        try {
          navigator.sendBeacon("/api/engine/stop", JSON.stringify({ kill: false }));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
      analyzeAbortRef.current?.abort();
      exploreAbortRef.current?.abort();
    };
  }, [engineStatus]);

  const useNativeEngine = Boolean(
    isOnline && engineStatus?.backend === "native" && engineStatus?.available,
  );

  // Derive progressive review results from evalMap
  const { analyzedMoves, summary, opening } = useMemo(
    () => buildProgressiveReview(game, evalMap),
    [game, evalMap],
  );

  // Active FEN (supports both main game line and What-If sub-variation!)
  const currentFen = useMemo(() => {
    if (whatIf.active && whatIf.currentIndex >= 0 && whatIf.moves[whatIf.currentIndex]) {
      return whatIf.moves[whatIf.currentIndex].fenAfter;
    }
    return game.fens[currentPly] ?? game.startingFen;
  }, [game, currentPly, whatIf]);

  const currentLastMove = useMemo(() => {
    if (whatIf.active && whatIf.currentIndex >= 0 && whatIf.moves[whatIf.currentIndex]) {
      const m = whatIf.moves[whatIf.currentIndex];
      return { from: m.from, to: m.to };
    }
    if (currentPly > 0 && game.moves[currentPly - 1]) {
      const m = game.moves[currentPly - 1];
      return { from: m.from, to: m.to };
    }
    return null;
  }, [game, currentPly, whatIf]);

  const currentBadge = useMemo(() => {
    if (whatIf.active) {
      if (whatIf.currentIndex === 0 && whatIf.playedMoveComparison) {
        return {
          square: whatIf.moves[0].to,
          classification: whatIf.playedMoveComparison.classification,
        };
      }
      return null;
    }
    const an = analyzedMoves.get(currentPly);
    if (!an) return null;
    return { square: an.to, classification: an.classification };
  }, [analyzedMoves, currentPly, whatIf]);

  const currentEvalForBar = useMemo(() => {
    if (whatIf.active) return whatIf.liveEval ?? evalMap.get(whatIf.anchorPly) ?? null;
    return liveEval ?? evalMap.get(currentPly) ?? null;
  }, [whatIf, liveEval, evalMap, currentPly]);

  const isCurrentCheckmate = useMemo(() => {
    try {
      return new Chess(currentFen).isCheckmate();
    } catch {
      return false;
    }
  }, [currentFen]);

  // Multi-color SVG arrow overlay with unambiguous semantics:
  //  - On Inaccuracy / Mistake / Miss / Blunder / Tricky with Show Best Move enabled:
  //    draws the MOVER's missed best move from the PRE-MOVE position (matching Coach Card text).
  //  - Never auto-draws opponent's next move on Book / Best / Brilliant / Great moves;
  //    only shown when opt-in `Next Hint` is toggled ON.
  const boardArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (whatIf.active) {
      if (whatIf.currentIndex === 0) {
        const m = whatIf.moves[0];
        out.push({ from: m.from, to: m.to, color: "#7c3aed", opacity: 0.72 });
      }
      const best = whatIf.liveEval?.bestMoveUci;
      if (best && best.length >= 4) {
        out.push({ from: best.slice(0, 2), to: best.slice(2, 4), color: "#16a34a", opacity: 0.85 });
      }
      return out;
    }

    const an = analyzedMoves.get(currentPly);
    const isErrorOrTricky =
      an &&
      (an.classification === "blunder" ||
        an.classification === "mistake" ||
        an.classification === "miss" ||
        an.classification === "inaccuracy" ||
        an.classification === "tricky");

    if (showBestArrow && isErrorOrTricky && an.bestMoveUci && an.bestMoveUci !== an.uci) {
      out.push({
        from: an.bestMoveUci.slice(0, 2),
        to: an.bestMoveUci.slice(2, 4),
        color: "#16a34a",
        opacity: 0.88,
      });
    } else if (showNextHint) {
      const nextBest = (liveEval ?? evalMap.get(currentPly))?.bestMoveUci;
      if (nextBest && nextBest.length >= 4) {
        out.push({
          from: nextBest.slice(0, 2),
          to: nextBest.slice(2, 4),
          color: "#2563eb",
          opacity: 0.78,
        });
      }
    }
    return out;
  }, [whatIf, showBestArrow, showNextHint, analyzedMoves, currentPly, liveEval, evalMap]);

  const stopEngine = useCallback(async () => {
    analyzeAbortRef.current?.abort();
    exploreAbortRef.current?.abort();
    wasmRef.current?.stop();
    setIsAnalyzing(false);
    setLiveEvaluating(false);
    setWhatIf((prev) => ({ ...prev, liveEvaluating: false }));
    if (useNativeEngine) {
      try {
        await fetch("/api/engine/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kill: false }),
        });
      } catch {
        // ignore
      }
    }
  }, [useNativeEngine]);

  // Persist completed full-game analysis into unified `chessley-db` Game Library
  const persistAnalysis = useCallback(
    async (
      targetGame: ParsedGame,
      source: GameSource,
      positions: PositionEvaluation[],
      depth: number,
      engineVersion: string,
    ) => {
      const map = new Map<number, PositionEvaluation>();
      for (const p of positions) map.set(p.ply, p);
      const { summary: finalSummary } = buildProgressiveReview(targetGame, map);
      if (!finalSummary) return;
      await upsertAnalyzedGame({
        game: targetGame,
        source,
        positions,
        summary: finalSummary,
        depth,
        engineVersion,
      });
      await refreshLibrary();
    },
    [refreshLibrary],
  );

  // Full game batch review (dual-mode: local native Stockfish 19 SSE or bundled Stockfish 19 Lite WASM)
  const runFullAnalysis = useCallback(
    async (
      targetGame: ParsedGame,
      opts?: { forceRefresh?: boolean; depthOverride?: 12 | 16 | 20; source?: GameSource },
    ) => {
      const depth = opts?.depthOverride ?? settings.reviewDepth;
      const source = opts?.source ?? gameSource;
      analyzeAbortRef.current?.abort();
      exploreAbortRef.current?.abort();
      wasmRef.current?.stop();
      setErrorBanner(null);

      // Check unified IndexedDB Library first (instant load, zero Stockfish load!)
      const id = normalizePgnId(targetGame.pgn);
      if (!opts?.forceRefresh) {
        const existing = libraryGames.find((r) => r.id === id) ?? (await listSavedGames()).find((r) => r.id === id);
        if (
          existing?.analysis &&
          existing.analysis.analysisVersion === ANALYSIS_VERSION &&
          existing.analysis.depth >= depth &&
          existing.analysis.positions.length === targetGame.fens.length
        ) {
          const restored = new Map<number, PositionEvaluation>();
          for (const pos of existing.analysis.positions) restored.set(pos.ply, pos);
          setEvalMap(restored);
          setLoadedFromCache(true);
          setLoadedAnalysisDepth(existing.analysis.depth);
          setIsAnalyzing(false);
          setAnalysisProgress(null);
          await updateGameMeta(id, { lastOpenedAt: new Date().toISOString() });
          await refreshLibrary();
          return;
        }
      }

      setLoadedFromCache(false);
      setIsAnalyzing(true);
      setEvalMap(new Map());
      setAnalysisProgress({ done: 0, total: targetGame.fens.length });

      const controller = new AbortController();
      analyzeAbortRef.current = controller;

      // WASM path (Vercel serverless, offline PWA, or when native binary absent)
      if (!useNativeEngine) {
        const wasmDepth = Math.min(depth, 14);
        try {
          if (!wasmRef.current) wasmRef.current = new WasmStockfishClient();
          const positions: PositionEvaluation[] = [];
          for (let i = 0; i < targetGame.fens.length; i++) {
            if (controller.signal.aborted) break;
            const ev = await wasmRef.current.evaluate(targetGame.fens[i], i, wasmDepth, 2);
            positions.push(ev);
            setEvalMap((prev) => {
              const next = new Map(prev);
              next.set(i, ev);
              return next;
            });
            setAnalysisProgress({ done: i + 1, total: targetGame.fens.length });
          }
          if (!controller.signal.aborted && positions.length === targetGame.fens.length) {
            await persistAnalysis(targetGame, source, positions, wasmDepth, "Stockfish 19 Lite (WASM)");
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            setErrorBanner(err instanceof Error ? err.message : "WASM analysis failed.");
          }
        } finally {
          if (analyzeAbortRef.current === controller) setIsAnalyzing(false);
        }
        return;
      }

      // Native Local Stockfish 19 SSE path
      try {
        const res = await fetch("/api/engine/analyze-game", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fens: targetGame.fens,
            depth,
            threads: settings.threads,
            hashMb: settings.hashMb,
            multiPV: 2,
          }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const text = await res.text();
          throw new Error(text || `Engine API returned ${res.status}`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const collected: PositionEvaluation[] = [];
        let activeVersion = engineStatus?.version || "Stockfish 19";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame.trim();
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            if (!raw) continue;
            const ev = JSON.parse(raw);

            if (ev.type === "start") {
              activeVersion = ev.version;
              setAnalysisProgress({ done: 0, total: ev.totalPositions });
            } else if (ev.type === "position") {
              collected.push(ev.evaluation as PositionEvaluation);
              setEvalMap((prev) => {
                const next = new Map(prev);
                next.set(ev.evaluation.ply, ev.evaluation);
                return next;
              });
              setAnalysisProgress({ done: ev.index + 1, total: ev.total });
            } else if (ev.type === "complete") {
              if (collected.length === targetGame.fens.length) {
                await persistAnalysis(targetGame, source, collected, depth, activeVersion);
              }
            } else if (ev.type === "error") {
              setErrorBanner(ev.message);
            }
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorBanner(err instanceof Error ? err.message : "Analysis failed.");
        }
      } finally {
        if (analyzeAbortRef.current === controller) {
          setIsAnalyzing(false);
        }
        fetchEngineStatus();
      }
    },
    [
      settings.reviewDepth,
      settings.threads,
      settings.hashMb,
      gameSource,
      libraryGames,
      useNativeEngine,
      engineStatus,
      persistAnalysis,
      refreshLibrary,
      fetchEngineStatus,
    ],
  );

  // Live MultiPV=3 exploration for What-If sandbox (dual-mode native/WASM)
  const triggerLiveExplore = useCallback(
    (fen: string, ply: number, isWhatIf: boolean) => {
      if (exploreTimerRef.current) clearTimeout(exploreTimerRef.current);
      exploreAbortRef.current?.abort();
      if (!useNativeEngine) wasmRef.current?.stop();

      if (isAnalyzing && !isWhatIf) return;

      const applyEvalUpdate = (ev: PositionEvaluation, isFinal: boolean) => {
        if (isWhatIf) {
          setWhatIf((prev) => {
            if (!prev.active) return prev;
            let comp = prev.playedMoveComparison;
            const playedMove = game.moves[prev.anchorPly];
            const anchorEval = evalMap.get(prev.anchorPly);
            const playedAfterEval = evalMap.get(prev.anchorPly + 1);
            if (prev.currentIndex === 0 && playedMove && playedAfterEval && anchorEval) {
              const mover = playedMove.color;
              const playedWin = sideWinPercent(
                evalToWinPercent(playedAfterEval.scoreCp, playedAfterEval.mate),
                mover,
              );
              const whatIfWin = sideWinPercent(evalToWinPercent(ev.scoreCp, ev.mate), mover);
              const anchorWin = sideWinPercent(
                evalToWinPercent(anchorEval.scoreCp, anchorEval.mate),
                mover,
              );
              const deltaPawnsMover =
                playedAfterEval.scoreCp !== null && ev.scoreCp !== null
                  ? ((ev.scoreCp - playedAfterEval.scoreCp) * (mover === "w" ? 1 : -1)) / 100
                  : null;
              const epLoss = Math.max(0, toExpectedPoints(anchorWin) - toExpectedPoints(whatIfWin));
              comp = {
                playedSan: playedMove.san,
                playedEvalWhite: playedAfterEval.scoreCp,
                playedMateWhite: playedAfterEval.mate,
                whatIfEvalWhite: ev.scoreCp,
                whatIfMateWhite: ev.mate,
                deltaWinPctMover: whatIfWin - playedWin,
                deltaPawnsMover,
                classification: quickClassifyDelta(epLoss),
              };
            }
            return {
              ...prev,
              liveEval: ev,
              liveEvaluating: !isFinal,
              playedMoveComparison: comp,
            };
          });
        } else {
          setLiveEval(ev);
          if (isFinal) setLiveEvaluating(false);
        }
      };

      exploreTimerRef.current = setTimeout(async () => {
        const controller = new AbortController();
        exploreAbortRef.current = controller;

        if (isWhatIf) setWhatIf((prev) => ({ ...prev, liveEvaluating: true }));
        else setLiveEvaluating(true);

        if (!useNativeEngine) {
          try {
            if (!wasmRef.current) wasmRef.current = new WasmStockfishClient();
            const ev = await wasmRef.current.evaluate(
              fen,
              ply,
              Math.min(settings.exploreDepth, 13),
              3,
              (partial) => {
                if (!controller.signal.aborted) applyEvalUpdate(partial, false);
              },
            );
            if (!controller.signal.aborted) applyEvalUpdate(ev, true);
          } catch {
            // cancelled
          } finally {
            if (exploreAbortRef.current === controller) {
              if (isWhatIf) setWhatIf((prev) => ({ ...prev, liveEvaluating: false }));
              else setLiveEvaluating(false);
            }
          }
          return;
        }

        try {
          const res = await fetch("/api/engine/explore", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fen,
              ply,
              depth: settings.exploreDepth,
              multiPV: 3,
              threads: settings.threads,
              hashMb: settings.hashMb,
            }),
            signal: controller.signal,
          });
          if (!res.ok || !res.body) return;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split("\n\n");
            buffer = frames.pop() ?? "";
            for (const frame of frames) {
              const line = frame.trim();
              if (!line.startsWith("data:")) continue;
              const parsed = JSON.parse(line.slice(5).trim());
              if (parsed.type === "update") {
                applyEvalUpdate(parsed.evaluation as PositionEvaluation, Boolean(parsed.isFinal));
              }
            }
          }
        } catch {
          // cancelled
        } finally {
          if (exploreAbortRef.current === controller) {
            if (isWhatIf) setWhatIf((prev) => ({ ...prev, liveEvaluating: false }));
            else setLiveEvaluating(false);
          }
        }
      }, 150);
    },
    [isAnalyzing, useNativeEngine, settings.exploreDepth, settings.threads, settings.hashMb, game.moves, evalMap],
  );

  // Select/load a new game from Import Modal
  const handleSelectGame = useCallback(
    (pgn: string, opts?: { flipBoard?: boolean; source?: GameSource }) => {
      const parsed = parsePgn(pgn);
      stopEngine();
      setIsPlaying(false);
      setGame(parsed);
      setGameSource(opts?.source ?? "pgn");
      setCurrentPly(0);
      setFlipped(Boolean(opts?.flipBoard));
      setWhatIf(INITIAL_WHAT_IF);
      setLiveEval(null);
      setEvalMap(new Map());
      setActiveTab("review");
      setLoadedFromCache(false);
      runFullAnalysis(parsed, { source: opts?.source ?? "pgn" });
    },
    [stopEngine, runFullAnalysis],
  );

  // Instant reopen from offline Game Library — ZERO Stockfish load!
  const handleOpenLibraryGame = useCallback(
    async (record: SavedGameRecord) => {
      await stopEngine();
      const parsed = parsePgn(record.pgn);
      setIsPlaying(false);
      setGame(parsed);
      setGameSource(record.headers.source);
      setCurrentPly(0);
      setFlipped(false);
      setWhatIf(INITIAL_WHAT_IF);
      setLiveEval(null);

      if (
        record.analysis &&
        record.analysis.analysisVersion === ANALYSIS_VERSION &&
        record.analysis.positions.length > 0
      ) {
        const restored = new Map<number, PositionEvaluation>();
        for (const p of record.analysis.positions) restored.set(p.ply, p);
        setEvalMap(restored);
        setLoadedFromCache(true);
        setLoadedAnalysisDepth(record.analysis.depth);
      } else if (record.analysis && record.analysis.positions.length > 0) {
        // Stale v1 analysis — auto-refresh under v2 calibration
        setEvalMap(new Map());
        setLoadedFromCache(false);
        runFullAnalysis(parsed, { forceRefresh: true, source: record.headers.source });
      } else {
        setEvalMap(new Map());
        setLoadedFromCache(false);
      }
      setActiveTab("review");
      await updateGameMeta(record.id, { lastOpenedAt: new Date().toISOString() });
      await refreshLibrary();
    },
    [stopEngine, refreshLibrary, runFullAnalysis],
  );

  const handleToggleLibraryStar = useCallback(
    async (id: string) => {
      const target = libraryGames.find((g) => g.id === id);
      if (!target) return;
      await updateGameMeta(id, { starred: !target.starred });
      await refreshLibrary();
    },
    [libraryGames, refreshLibrary],
  );

  const handleUpdateLibraryMeta = useCallback(
    async (id: string, notes: string, tags: string[]) => {
      await updateGameMeta(id, { notes, tags });
      await refreshLibrary();
    },
    [refreshLibrary],
  );

  const handleDeleteLibraryGame = useCallback(
    async (record: SavedGameRecord) => {
      await deleteSavedGame(record.id);
      await refreshLibrary();
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setUndoDeleted(record);
      undoTimerRef.current = setTimeout(() => setUndoDeleted(null), 6000);
    },
    [refreshLibrary],
  );

  const handleUndoDelete = useCallback(async () => {
    if (!undoDeleted) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    await saveGameRecord(undoDeleted);
    setUndoDeleted(null);
    await refreshLibrary();
  }, [undoDeleted, refreshLibrary]);

  const handleImportLibraryJson = useCallback(
    async (jsonStr: string) => {
      const count = await importLibraryJson(jsonStr);
      await refreshLibrary();
      return count;
    },
    [refreshLibrary],
  );

  const handleSaveCurrentGame = useCallback(async () => {
    await saveUnanalyzedGame(game, gameSource);
    await refreshLibrary();
  }, [game, gameSource, refreshLibrary]);

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === "accepted") setInstallPrompt(null);
  }, [installPrompt]);

  // Handle user dragging/clicking a piece on the board -> enter What-If branch!
  const handleBoardMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol): boolean => {
      const chess = new Chess(currentFen);
      let moved;
      try {
        moved = chess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!moved) return false;

      if (isAnalyzing) {
        analyzeAbortRef.current?.abort();
        wasmRef.current?.stop();
        setIsAnalyzing(false);
      }

      const newEntry = {
        san: moved.san,
        uci: `${moved.from}${moved.to}${moved.promotion ?? ""}`,
        fenAfter: chess.fen(),
        from: moved.from,
        to: moved.to,
      };

      const nextAnchor = whatIf.active ? whatIf.anchorPly : currentPly;
      const nextMoves = whatIf.active
        ? [...whatIf.moves.slice(0, whatIf.currentIndex + 1), newEntry]
        : [newEntry];
      const nextIdx = nextMoves.length - 1;

      setIsPlaying(false);
      setActiveTab("engine");
      setWhatIf({
        active: true,
        anchorPly: nextAnchor,
        moves: nextMoves,
        currentIndex: nextIdx,
        liveEval: null,
        liveEvaluating: true,
        playedMoveComparison: null,
      });

      triggerLiveExplore(newEntry.fenAfter, nextAnchor + nextIdx + 1, true);
      return true;
    },
    [currentFen, isAnalyzing, whatIf, currentPly, triggerLiveExplore],
  );

  const handlePlayPvLine = useCallback(
    (baseFen: string, pvUci: string[], upToIdx: number) => {
      const chess = new Chess(baseFen);
      const added: WhatIfState["moves"] = [];
      for (let i = 0; i <= upToIdx && i < pvUci.length; i++) {
        const u = pvUci[i];
        try {
          const m = chess.move({
            from: u.slice(0, 2) as Square,
            to: u.slice(2, 4) as Square,
            promotion: u.length > 4 ? (u[4] as PieceSymbol) : undefined,
          });
          if (!m) break;
          added.push({
            san: m.san,
            uci: `${m.from}${m.to}${m.promotion ?? ""}`,
            fenAfter: chess.fen(),
            from: m.from,
            to: m.to,
          });
        } catch {
          break;
        }
      }
      if (added.length === 0) return;

      const anchor = whatIf.active ? whatIf.anchorPly : currentPly;
      const prefix = whatIf.active ? whatIf.moves.slice(0, whatIf.currentIndex + 1) : [];
      const combined = [...prefix, ...added];
      const lastFen = combined[combined.length - 1].fenAfter;

      setWhatIf({
        active: true,
        anchorPly: anchor,
        moves: combined,
        currentIndex: combined.length - 1,
        liveEval: null,
        liveEvaluating: true,
        playedMoveComparison: null,
      });
      triggerLiveExplore(lastFen, anchor + combined.length, true);
    },
    [whatIf, currentPly, triggerLiveExplore],
  );

  const handleReturnToMain = useCallback(() => {
    exploreAbortRef.current?.abort();
    wasmRef.current?.stop();
    const targetPly = whatIf.anchorPly;
    setWhatIf(INITIAL_WHAT_IF);
    setCurrentPly(targetPly);
    setLiveEval(null);
  }, [whatIf.anchorPly]);

  const handleSelectPly = useCallback(
    (ply: number) => {
      const clamped = Math.max(0, Math.min(game.moves.length, ply));
      setWhatIf(INITIAL_WHAT_IF);
      setLiveEval(null);
      setCurrentPly(clamped);
    },
    [game.moves.length],
  );

  // Auto-play interval
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      setCurrentPly((p) => {
        if (p >= game.moves.length) {
          setIsPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 900);
    return () => clearInterval(timer);
  }, [isPlaying, game.moves.length]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || importOpen) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (whatIf.active) {
          if (whatIf.currentIndex > 0) {
            const nextIdx = whatIf.currentIndex - 1;
            setWhatIf((prev) => ({ ...prev, currentIndex: nextIdx }));
            triggerLiveExplore(whatIf.moves[nextIdx].fenAfter, whatIf.anchorPly + nextIdx + 1, true);
          } else {
            handleReturnToMain();
          }
        } else {
          handleSelectPly(currentPly - 1);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (whatIf.active && whatIf.currentIndex < whatIf.moves.length - 1) {
          const nextIdx = whatIf.currentIndex + 1;
          setWhatIf((prev) => ({ ...prev, currentIndex: nextIdx }));
          triggerLiveExplore(whatIf.moves[nextIdx].fenAfter, whatIf.anchorPly + nextIdx + 1, true);
        } else if (!whatIf.active) {
          handleSelectPly(currentPly + 1);
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        handleSelectPly(0);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        handleSelectPly(game.moves.length);
      } else if (e.key === "f" || e.key === "F") {
        setFlipped((f) => !f);
      } else if (e.key === " ") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [importOpen, whatIf, currentPly, game.moves.length, handleSelectPly, handleReturnToMain, triggerLiveExplore]);

  const material = useMemo(() => computeCapturedMaterial(currentFen), [currentFen]);
  const topPlayer = flipped
    ? { name: game.white, elo: game.whiteElo, isWhite: true }
    : { name: game.black, elo: game.blackElo, isWhite: false };
  const botPlayer = flipped
    ? { name: game.black, elo: game.blackElo, isWhite: false }
    : { name: game.white, elo: game.whiteElo, isWhite: true };

  const nextHintSan = useMemo(() => {
    if (!showNextHint) return null;
    const uci = currentEvalForBar?.bestMoveUci;
    return uci ? uciToSan(currentFen, uci) : null;
  }, [showNextHint, currentEvalForBar, currentFen]);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col">
      <HeaderBar
        engineStatus={engineStatus}
        settings={settings}
        onChangeSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        onOpenImport={() => setImportOpen(true)}
        onStopEngine={stopEngine}
        onAnalyzeCurrent={() => runFullAnalysis(game, { forceRefresh: true })}
        isAnalyzing={isAnalyzing}
        analysisProgress={analysisProgress}
        loadedFromCache={loadedFromCache}
        loadedAnalysisDepth={loadedAnalysisDepth}
        hasGame={Boolean(game)}
        isOnline={isOnline}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={handleInstallPwa}
      />

      {errorBanner && (
        <div className="shrink-0 max-w-[1440px] w-full mx-auto px-3 sm:px-5 mb-1">
          <div className="rounded-xl border border-red-200 bg-red-50/95 px-4 py-1.5 text-xs text-red-800 flex items-center justify-between gap-2">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 min-h-0 lg:h-[calc(100vh-56px)] lg:overflow-hidden max-w-[1440px] w-full mx-auto px-3 sm:px-5 pb-3 pt-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(380px,0.92fr)] gap-4 items-stretch">
        {/* LEFT COLUMN: Zero-scroll dynamically sized board + player bars + EvalBar + playback */}
        <section className="flex flex-col justify-center gap-1.5 min-h-0 w-full max-w-[660px] mx-auto lg:mx-0 lg:justify-self-end">
          <div
            className="flex flex-col gap-1.5 mx-auto w-full"
            style={{
              maxWidth:
                evalMap.size === 0 && !isAnalyzing
                  ? "min(100%, calc(100vh - 242px + 42px))"
                  : "min(100%, calc(100vh - 196px + 42px))",
            }}
          >
            {/* Top Player Bar */}
            <div className="flex items-center justify-between h-7 px-0.5 pl-10">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                    topPlayer.isWhite ? "bg-white border-slate-400" : "bg-slate-800 border-slate-700"
                  }`}
                />
                <span className="text-sm font-bold text-slate-900 truncate">{topPlayer.name}</span>
                {topPlayer.elo && (
                  <span className="text-xs font-mono text-slate-500">({topPlayer.elo})</span>
                )}
                <MaterialStrip
                  missing={topPlayer.isWhite ? material.blackMissing : material.whiteMissing}
                  colorOfMissing={topPlayer.isWhite ? "b" : "w"}
                  advantage={
                    topPlayer.isWhite
                      ? Math.max(0, material.advantage)
                      : Math.max(0, -material.advantage)
                  }
                />
              </div>
              {nextHintSan && !whatIf.active && (
                <span className="hidden sm:inline text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-2 py-0.5">
                  Hint: {nextHintSan}
                </span>
              )}
            </div>

            {/* EvalBar + Dynamic Square ChessBoard */}
            <div className="flex gap-2.5 items-stretch">
              <EvalBar
                scoreCp={currentEvalForBar?.scoreCp ?? null}
                mate={currentEvalForBar?.mate ?? null}
                isCheckmate={isCurrentCheckmate}
                flipped={flipped}
                isAnalyzing={isAnalyzing || liveEvaluating || whatIf.liveEvaluating}
              />
              <div
                className="flex-1 min-w-0"
                style={{
                  maxWidth:
                    evalMap.size === 0 && !isAnalyzing
                      ? "min(100%, calc(100vh - 242px))"
                      : "min(100%, calc(100vh - 200px))",
                }}
              >
                <ChessBoard
                  fen={currentFen}
                  flipped={flipped}
                  lastMove={currentLastMove}
                  badge={currentBadge}
                  arrows={boardArrows}
                  onMove={handleBoardMove}
                />
              </div>
            </div>

            {/* Bottom Player Bar */}
            <div className="flex items-center justify-between h-7 px-0.5 pl-10">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                    botPlayer.isWhite ? "bg-white border-slate-400" : "bg-slate-800 border-slate-700"
                  }`}
                />
                <span className="text-sm font-bold text-slate-900 truncate">{botPlayer.name}</span>
                {botPlayer.elo && (
                  <span className="text-xs font-mono text-slate-500">({botPlayer.elo})</span>
                )}
                <MaterialStrip
                  missing={botPlayer.isWhite ? material.blackMissing : material.whiteMissing}
                  colorOfMissing={botPlayer.isWhite ? "b" : "w"}
                  advantage={
                    botPlayer.isWhite
                      ? Math.max(0, material.advantage)
                      : Math.max(0, -material.advantage)
                  }
                />
              </div>
              <span className="text-[11px] font-mono text-slate-500 truncate ml-2">
                {game.event} · {game.result}
              </span>
            </div>

            {/* Playback Controls */}
            <div className="pl-10">
              <PlaybackControls
                currentPly={currentPly}
                maxPly={game.moves.length}
                isPlaying={isPlaying}
                showBestArrow={showBestArrow}
                showNextHint={showNextHint}
                onFirst={() => handleSelectPly(0)}
                onPrev={() => handleSelectPly(currentPly - 1)}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onNext={() => handleSelectPly(currentPly + 1)}
                onLast={() => handleSelectPly(game.moves.length)}
                onFlip={() => setFlipped((f) => !f)}
                onToggleBestArrow={() => setShowBestArrow((s) => !s)}
                onToggleNextHint={() => setShowNextHint((s) => !s)}
              />
            </div>

            {evalMap.size === 0 && !isAnalyzing && (
              <div className="pl-10">
                <MagneticButton
                  type="button"
                  strength={3}
                  onClick={() => runFullAnalysis(game)}
                  className="w-full rounded-xl bg-gradient-to-r from-teal-600 to-blue-600 hover:from-teal-500 hover:to-blue-500 text-white py-2 text-xs sm:text-sm font-semibold shadow-sm"
                >
                  Analyze {game.white} vs {game.black} (Depth{" "}
                  {useNativeEngine ? settings.reviewDepth : Math.min(settings.reviewDepth, 14)})
                </MagneticButton>
              </div>
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Internally scrolling Tabbed Review / Moves / Engine / Library */}
        <section className="w-full max-w-[660px] mx-auto lg:mx-0 min-h-0 h-full overflow-hidden">
          <ReviewPanel
            game={game}
            currentPly={currentPly}
            onSelectPly={handleSelectPly}
            evalMap={evalMap}
            analyzedMoves={analyzedMoves}
            summary={summary}
            opening={opening}
            isAnalyzing={isAnalyzing}
            analysisProgress={analysisProgress}
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            whatIf={whatIf}
            onReturnToMain={handleReturnToMain}
            onPlayPvLine={handlePlayPvLine}
            onStepWhatIf={(idx) => {
              const target = whatIf.moves[idx];
              if (!target) return;
              setWhatIf((prev) => ({ ...prev, currentIndex: idx }));
              triggerLiveExplore(target.fenAfter, whatIf.anchorPly + idx + 1, true);
            }}
            liveEval={liveEval}
            liveEvaluating={liveEvaluating}
            currentFen={currentFen}
            perspective={flipped ? "b" : "w"}
            libraryGames={libraryGames}
            activeGameId={activeGameId}
            onOpenLibraryGame={handleOpenLibraryGame}
            onToggleLibraryStar={handleToggleLibraryStar}
            onUpdateLibraryMeta={handleUpdateLibraryMeta}
            onDeleteLibraryGame={handleDeleteLibraryGame}
            onImportLibraryJson={handleImportLibraryJson}
            onSaveCurrentGame={handleSaveCurrentGame}
            currentGameSaved={currentGameSaved}
          />
        </section>
      </main>

      {/* Undo Delete Toast */}
      {undoDeleted && (
        <div className="animate-sheet-up fixed bottom-4 left-1/2 -translate-x-1/2 z-50 glass-panel-strong rounded-xl px-4 py-2.5 flex items-center gap-3 text-xs shadow-lg">
          <span className="text-slate-800">
            Deleted <strong>{undoDeleted.headers.white} vs {undoDeleted.headers.black}</strong>
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="rounded-lg bg-slate-900 text-white px-2.5 py-1 font-semibold hover:bg-blue-600 transition"
          >
            Undo
          </button>
        </div>
      )}

      {importOpen && (
        <ImportModal
          open={importOpen}
          isOnline={isOnline}
          onClose={() => setImportOpen(false)}
          onSelectGame={handleSelectGame}
        />
      )}
    </div>
  );
}
