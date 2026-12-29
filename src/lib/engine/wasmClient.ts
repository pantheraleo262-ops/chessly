/**
 * Browser-side Stockfish 19 Lite WASM Web Worker engine.
 * Loads self-hosted assets from /stockfish/stockfish-19-lite-single.{js,wasm}
 * so offline PWA and serverless Vercel deployments work with zero CDN dependency
 * and zero COOP/COEP headers.
 */
import type { EngineLine, PositionEvaluation } from "@/lib/engine/types";
import { evalToWinPercent } from "@/lib/analysis/winProbability";
import { pvUciToSan } from "@/lib/chess/pgn";
import { Chess } from "chess.js";

const WASM_WORKER_SCRIPT = "/stockfish/stockfish-19-lite-single.js";

export class WasmStockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private activeResolve: ((ev: PositionEvaluation) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeFen = "";
  private activePly = 0;
  private activeSide: "w" | "b" = "w";
  private activeMultiPV = 2;
  private lines = new Map<number, EngineLine>();
  private onProgress: ((ev: PositionEvaluation) => void) | null = null;
  private lastProgressMs = 0;

  public async init(): Promise<void> {
    if (this.worker && this.ready) return;
    if (this.initPromise) return this.initPromise;
    if (typeof window === "undefined") {
      throw new Error("WASM Stockfish only runs in the browser");
    }

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker(WASM_WORKER_SCRIPT);
        this.worker = worker;

        const timer = setTimeout(() => {
          this.initPromise = null;
          reject(new Error("Stockfish WASM init timed out"));
        }, 20_000);

        worker.onmessage = (e) => {
          const line = String(e.data || "").trim();
          if (line === "uciok") {
            clearTimeout(timer);
            this.ready = true;
            resolve();
            return;
          }
          this.handleLine(line);
        };

        worker.onerror = () => {
          clearTimeout(timer);
          this.initPromise = null;
          reject(new Error("Stockfish WASM worker failed to load"));
        };

        worker.postMessage("uci");
      } catch (err) {
        this.initPromise = null;
        reject(err instanceof Error ? err : new Error("Failed to spawn WASM worker"));
      }
    });

    return this.initPromise;
  }

  private handleLine(line: string) {
    if (!this.activeResolve) return;

    if (line.startsWith("info ") && line.includes(" score ") && line.includes(" pv ")) {
      if (line.includes(" upperbound") || line.includes(" lowerbound")) return;
      const tokens = line.split(/\s+/);
      let depth = 0;
      let multipv = 1;
      let scoreCp: number | null = null;
      let mate: number | null = null;
      let nodes = 0;
      let nps = 0;
      let timeMs = 0;
      let pvUci: string[] = [];

      for (let i = 1; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === "depth" && i + 1 < tokens.length) depth = parseInt(tokens[++i], 10);
        else if (t === "multipv" && i + 1 < tokens.length) multipv = parseInt(tokens[++i], 10);
        else if (t === "nodes" && i + 1 < tokens.length) nodes = parseInt(tokens[++i], 10);
        else if (t === "nps" && i + 1 < tokens.length) nps = parseInt(tokens[++i], 10);
        else if (t === "time" && i + 1 < tokens.length) timeMs = parseInt(tokens[++i], 10);
        else if (t === "score" && i + 2 < tokens.length) {
          const kind = tokens[++i];
          const val = parseInt(tokens[++i], 10);
          const flip = this.activeSide === "b" ? -1 : 1;
          if (kind === "cp") {
            scoreCp = val * flip;
            mate = null;
          } else if (kind === "mate") {
            mate = val * flip;
            scoreCp = null;
          }
        } else if (t === "pv") {
          pvUci = tokens.slice(i + 1).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m));
          break;
        }
      }

      if (depth > 0 && pvUci.length > 0) {
        const prev = this.lines.get(multipv);
        if (!prev || depth >= prev.depth) {
          this.lines.set(multipv, {
            multipv,
            depth,
            scoreCp,
            mate,
            pvUci,
            pvSan: pvUciToSan(this.activeFen, pvUci, 8),
            nodes,
            nps,
            timeMs,
          });
          const now = Date.now();
          if (multipv === 1 && this.onProgress && depth >= 6 && now - this.lastProgressMs > 180) {
            this.lastProgressMs = now;
            this.onProgress(this.buildEval(null));
          }
        }
      }
    } else if (line.startsWith("bestmove ")) {
      const bm = line.split(/\s+/)[1];
      const ev = this.buildEval(bm && bm !== "(none)" ? bm : null);
      const res = this.activeResolve;
      this.activeResolve = null;
      this.activeReject = null;
      this.onProgress = null;
      res(ev);
    }
  }

  private buildEval(bestMoveUci: string | null): PositionEvaluation {
    const sorted = Array.from(this.lines.values())
      .sort((a, b) => a.multipv - b.multipv)
      .slice(0, this.activeMultiPV);
    const top = sorted[0];
    return {
      fen: this.activeFen,
      ply: this.activePly,
      depth: sorted.reduce((m, l) => Math.max(m, l.depth), 0),
      multiPV: this.activeMultiPV,
      lines: sorted,
      bestMoveUci: bestMoveUci ?? top?.pvUci[0] ?? null,
      scoreCp: top?.scoreCp ?? null,
      mate: top?.mate ?? null,
      winPctWhite: evalToWinPercent(top?.scoreCp ?? null, top?.mate ?? null),
    };
  }

  public async evaluate(
    fen: string,
    ply: number,
    depth: number,
    multiPV: number,
    onProgress?: (ev: PositionEvaluation) => void,
  ): Promise<PositionEvaluation> {
    await this.init();
    this.stop();

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      const mate = chess.isCheckmate() ? (chess.turn() === "w" ? -1 : 1) : null;
      return {
        fen: chess.fen(),
        ply,
        depth,
        multiPV,
        lines: [],
        bestMoveUci: null,
        scoreCp: mate === null ? 0 : null,
        mate,
        winPctWhite: chess.isCheckmate() ? (chess.turn() === "w" ? 0.1 : 99.9) : 50,
      };
    }

    this.activeFen = chess.fen();
    this.activePly = ply;
    this.activeSide = chess.turn();
    this.activeMultiPV = multiPV;
    this.lines = new Map();
    this.onProgress = onProgress ?? null;
    this.lastProgressMs = 0;

    return new Promise((resolve, reject) => {
      this.activeResolve = resolve;
      this.activeReject = reject;
      this.worker?.postMessage(`setoption name MultiPV value ${multiPV}`);
      this.worker?.postMessage(`position fen ${this.activeFen}`);
      // Cap single-threaded WASM softly so browser UI stays responsive
      const safeDepth = Math.max(8, Math.min(depth, 16));
      this.worker?.postMessage(`go depth ${safeDepth}`);
    });
  }

  public stop() {
    this.worker?.postMessage("stop");
    if (this.activeReject) {
      const rej = this.activeReject;
      this.activeResolve = null;
      this.activeReject = null;
      this.onProgress = null;
      rej(new Error("Analysis cancelled"));
    }
  }

  public dispose() {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
  }
}
