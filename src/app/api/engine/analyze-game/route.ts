import { Chess } from "chess.js";
import { getStockfishManager, getThermalDefaults } from "@/lib/engine/stockfishManager";
import type { AnalyzeGameEvent } from "@/lib/engine/types";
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

  // Validate all FENs up front so SF 19 strict-mode never receives invalid input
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

  // Immediately abort Stockfish when client disconnects / closes tab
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
        // Cancel any previous exploration / batch job cleanly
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

        for (let i = 0; i < body.fens.length; i++) {
          if (abortController.signal.aborted || req.signal.aborted) {
            send({ type: "cancelled" });
            finish();
            return;
          }

          // Use MultiPV=2 by default, escalating to 3 in critical/balanced tactical positions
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
                });
              }
            },
          });

          prevWinPctWhite = evalToWinPercent(evaluation.scoreCp, evaluation.mate);

          send({
            type: "position",
            index: i,
            total: body.fens.length,
            evaluation,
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
