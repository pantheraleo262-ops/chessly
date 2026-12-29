import { Chess } from "chess.js";
import { getStockfishManager, getThermalDefaults } from "@/lib/engine/stockfishManager";
import type { AnalyzeGameEvent, PositionEvaluation } from "@/lib/engine/types";
import { evalToWinPercent } from "@/lib/analysis/winProbability";

export const maxDuration = 300;

interface AnalyzeRequestBody {
  fens: string[];
  depth?: number;
  threads?: number;
  hashMb?: number;
  multiPV?: number;
}

function encodeSse(event: AnalyzeGameEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

function selectCriticalIndices(evals: PositionEvaluation[], baseDepth: number): number[] {
  if (baseDepth >= 20) return [];
  const scores = new Map<number, number>();

  for (let i = 1; i < evals.length; i++) {
    const prev = evals[i - 1];
    const cur = evals[i];
    if (!prev || !cur) continue;

    const swingWin = Math.abs(cur.winPctWhite - prev.winPctWhite);
    const swingCp =
      prev.scoreCp !== null && cur.scoreCp !== null ? Math.abs(cur.scoreCp - prev.scoreCp) : 0;
    const mateAppeared = prev.mate === null && cur.mate !== null;
    const nearMateCheck = prev.scoreCp !== null && Math.abs(prev.scoreCp) >= 700 && prev.mate === null;
    const pv1 = prev.lines[0];
    const pv2 = prev.lines[1];
    const narrowPvGap =
      pv1 && pv2 && pv1.scoreCp !== null && pv2.scoreCp !== null && Math.abs(pv1.scoreCp - pv2.scoreCp) < 80;

    if (swingWin >= 9 || swingCp >= 120 || mateAppeared || nearMateCheck || (i >= 10 && narrowPvGap && Math.abs(cur.winPctWhite - 50) < 30)) {
      const impact = swingWin + Math.min(20, swingCp / 40) + (mateAppeared ? 40 : 0) + (nearMateCheck ? 15 : 0);
      scores.set(i - 1, Math.max(scores.get(i - 1) ?? 0, impact));
      scores.set(i, Math.max(scores.get(i) ?? 0, impact));
    }
  }

  // Cap Pass 2 to the 12 highest-impact critical positions so laptop thermals stay cool
  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([idx]) => idx)
    .sort((a, b) => a - b);
}

export async function POST(req: Request) {
  let body: AnalyzeRequestBody;
  try {
    body = (await req.json()) as AnalyzeRequestBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), { status: 400 });
  }

  if (!Array.isArray(body.fens) || body.fens.length === 0) {
    return new Response(JSON.stringify({ error: "fens array is required" }), { status: 400 });
  }

  for (let i = 0; i < body.fens.length; i++) {
    try {
      new Chess(body.fens[i]);
    } catch {
      return new Response(JSON.stringify({ error: `Invalid FEN at ply ${i}` }), { status: 400 });
    }
  }

  const thermal = getThermalDefaults();
  const depth = body.depth === 12 || body.depth === 16 || body.depth === 20 ? body.depth : 16;
  const threads = Math.max(1, Math.min(thermal.maxRecommendedThreads, body.threads ?? thermal.defaultThreads));
  const hashMb = Math.max(32, Math.min(256, body.hashMb ?? thermal.defaultHashMb));
  const baseMultiPV = body.multiPV === 3 ? 3 : 2;

  const mgr = getStockfishManager();
  const abortController = new AbortController();

  req.signal.addEventListener("abort", () => {
    abortController.abort();
    mgr.stopCurrent("batch-review");
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const startedAt = Date.now();
      let closed = false;

      const send = (ev: AnalyzeGameEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encodeSse(ev));
        } catch {
          closed = true;
        }
      };

      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore
        }
      };

      try {
        mgr.stopCurrent();

        const status = mgr.getStatus();
        if (!status.available) {
          send({ type: "error", message: "Local Stockfish binary not found." });
          finish();
          return;
        }

        send({
          type: "start",
          totalPositions: body.fens.length,
          depth,
          threads,
          hashMb,
          version: status.version,
        });

        let prevWinPctWhite = 50;
        let lastProgressSent = 0;
        const pass1Results: PositionEvaluation[] = [];

        // PASS 1: Fast baseline scan at requested depth
        for (let i = 0; i < body.fens.length; i++) {
          if (abortController.signal.aborted || req.signal.aborted) {
            send({ type: "cancelled" });
            finish();
            return;
          }

          const evalDistFromEqual = Math.abs(prevWinPctWhite - 50);
          const positionMultiPV =
            baseMultiPV === 3 ? 3 : i >= 12 && evalDistFromEqual < 22 ? 3 : 2;

          const evaluation = await mgr.evaluatePosition({
            fen: body.fens[i],
            ply: i,
            depth,
            multiPV: positionMultiPV,
            threads,
            hashMb,
            signal: abortController.signal,
            jobLabel: "batch-review",
            onProgress: (curDepth) => {
              const now = Date.now();
              if (now - lastProgressSent > 180 || curDepth === depth) {
                lastProgressSent = now;
                send({
                  type: "progress",
                  index: i,
                  total: body.fens.length,
                  ply: i,
                  currentDepth: curDepth,
                  targetDepth: depth,
                  pass: 1,
                });
              }
            },
          });

          prevWinPctWhite = evalToWinPercent(evaluation.scoreCp, evaluation.mate);
          pass1Results.push(evaluation);

          send({
            type: "position",
            index: i,
            total: body.fens.length,
            evaluation,
            pass: 1,
          });
        }

        // PASS 2: Adaptive Critical Position Deepening (depth + 3 capped at D20, MultiPV = 3)
        const criticalIndices = selectCriticalIndices(pass1Results, depth);
        const deepDepth = Math.min(20, depth + 3);
        for (let k = 0; k < criticalIndices.length; k++) {
          if (abortController.signal.aborted || req.signal.aborted) {
            send({ type: "cancelled" });
            finish();
            return;
          }
          const idx = criticalIndices[k];
          const refined = await mgr.evaluatePosition({
            fen: body.fens[idx],
            ply: idx,
            depth: deepDepth,
            multiPV: 3,
            threads,
            hashMb,
            signal: abortController.signal,
            jobLabel: "batch-review",
          });
          send({
            type: "position",
            index: idx,
            total: body.fens.length,
            evaluation: refined,
            pass: 2,
          });
        }

        send({
          type: "complete",
          elapsedMs: Date.now() - startedAt,
          totalPositions: body.fens.length,
        });
      } catch (err) {
        if (abortController.signal.aborted || req.signal.aborted) {
          send({ type: "cancelled" });
        } else {
          const message = err instanceof Error ? err.message : "Engine analysis error";
          send({ type: "error", message });
        }
      } finally {
        mgr.setJobLabel(null);
        finish();
      }
    },
    cancel() {
      abortController.abort();
      mgr.stopCurrent("batch-review");
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
