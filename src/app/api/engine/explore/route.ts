import { Chess } from "chess.js";
import { getStockfishManager, getThermalDefaults } from "@/lib/engine/stockfishManager";
import type { ExploreEvent } from "@/lib/engine/types";

export const maxDuration = 60;

interface ExploreRequestBody {
  fen: string;
  ply?: number;
  depth?: number;
  multiPV?: number;
  threads?: number;
  hashMb?: number;
}

function encodeSse(event: ExploreEvent): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(req: Request) {
  let body: ExploreRequestBody;
  try {
    body = (await req.json()) as ExploreRequestBody;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), { status: 400 });
  }

  try {
    new Chess(body.fen);
  } catch {
    return new Response(JSON.stringify({ error: "Invalid FEN position" }), { status: 400 });
  }

  const thermal = getThermalDefaults();
  const depth = Math.max(8, Math.min(22, Math.round(body.depth ?? 15)));
  const multiPV = Math.max(1, Math.min(4, Math.round(body.multiPV ?? 3)));
  const threads = Math.max(1, Math.min(thermal.maxRecommendedThreads, body.threads ?? thermal.defaultThreads));
  const hashMb = Math.max(32, Math.min(256, body.hashMb ?? thermal.defaultHashMb));

  const mgr = getStockfishManager();
  const abortController = new AbortController();

  req.signal.addEventListener("abort", () => {
    abortController.abort();
    mgr.stopCurrent("explore");
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (ev: ExploreEvent) => {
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
        let lastSent = 0;
        const evaluation = await mgr.evaluatePosition({
          fen: body.fen,
          ply: body.ply ?? 0,
          depth,
          multiPV,
          threads,
          hashMb,
          signal: abortController.signal,
          jobLabel: "explore",
          preemptPrevious: true,
          onProgress: (curDepth, partialEval) => {
            const now = Date.now();
            if (curDepth >= 6 && (now - lastSent > 200 || curDepth === depth)) {
              lastSent = now;
              send({ type: "update", evaluation: partialEval, isFinal: false });
            }
          },
        });
        send({ type: "update", evaluation, isFinal: true });
      } catch (err) {
        if (abortController.signal.aborted || req.signal.aborted) {
          send({ type: "cancelled" });
        } else {
          send({
            type: "error",
            message: err instanceof Error ? err.message : "Live exploration failed",
          });
        }
      } finally {
        mgr.setJobLabel(null);
        finish();
      }
    },
    cancel() {
      abortController.abort();
      mgr.stopCurrent("explore");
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
