import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { Chess } from "chess.js";
import type { EngineLine, EngineStatus, PositionEvaluation } from "@/lib/engine/types";
import { evalToWinPercent } from "@/lib/analysis/winProbability";
import { pvUciToSan } from "@/lib/chess/pgn";

const BIN_DIR = path.join(process.cwd(), "bin", "stockfish");
const META_PATH = path.join(BIN_DIR, "meta.json");
const IDLE_TIMEOUT_MS = 90_000;
const IS_WIN = process.platform === "win32";

interface BinaryMeta {
  version: string;
  exePath: string;
  source: string;
}

interface ActiveSearch {
  id: number;
  fen: string;
  ply: number;
  sideToMove: "w" | "b";
  targetDepth: number;
  multiPV: number;
  linesByPv: Map<number, EngineLine>;
  bestMoveUci: string | null;
  cancelled: boolean;
  resolved: boolean;
  onProgress?: (depth: number, evaluation: PositionEvaluation) => void;
  resolve: (ev: PositionEvaluation) => void;
  reject: (err: Error) => void;
}

function findExeInDir(dir: string, maxDepth = 4): string | null {
  if (!dir || !fs.existsSync(dir)) return null;
  const results: string[] = [];
  const walk = (cur: string, depth: number) => {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        const isMatch = IS_WIN
          ? lower.includes("stockfish") && lower.endsWith(".exe")
          : lower.includes("stockfish") && !lower.endsWith(".zip") && !lower.endsWith(".json");
        if (isMatch) results.push(full);
      }
    }
  };
  walk(dir, 0);
  results.sort((a, b) => {
    const score = (p: string) => {
      const l = path.basename(p).toLowerCase();
      if (l.includes("universal")) return 0;
      if (l.includes("avx2")) return 1;
      if (l.includes("sse41")) return 2;
      return 3;
    };
    return score(a) - score(b) || a.length - b.length;
  });
  return results[0] ?? null;
}

export function detectStockfishBinary(): BinaryMeta | null {
  // Never probe native binaries in serverless cloud environments (e.g., Vercel)
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return null;
  }
  // 1. Cached meta.json from setup script
  if (fs.existsSync(META_PATH)) {
    try {
      const meta = JSON.parse(fs.readFileSync(META_PATH, "utf8")) as Partial<BinaryMeta>;
      if (meta.exePath && fs.existsSync(meta.exePath)) {
        return {
          version: meta.version || "Stockfish",
          exePath: meta.exePath,
          source: meta.source || "local-bin",
        };
      }
    } catch {
      // ignore corrupted meta
    }
  }
  // 2. Env var override
  if (process.env.STOCKFISH_PATH && fs.existsSync(process.env.STOCKFISH_PATH)) {
    return {
      version: "Stockfish (custom path)",
      exePath: process.env.STOCKFISH_PATH,
      source: "env",
    };
  }
  // 3. Local ./bin/stockfish directory
  const local = findExeInDir(BIN_DIR, 4);
  if (local) {
    return { version: "Stockfish (local)", exePath: local, source: "local-bin" };
  }
  // 4. System PATH (only when running locally)
  try {
    const cmd = IS_WIN ? "where.exe stockfish" : "which stockfish";
    const found = execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s && fs.existsSync(s));
    if (found) {
      return { version: "Stockfish (PATH)", exePath: found, source: "path" };
    }
  } catch {
    // not in PATH
  }
  return null;
}

export function getThermalDefaults() {
  const cpus = os.cpus();
  const logicalCores = Math.max(1, cpus.length);
  const maxRecommendedThreads = Math.min(4, Math.max(1, Math.floor(logicalCores / 2)));
  // User-requested default: 2 threads so laptop CPUs (e.g. i5-8350U) stay cool and responsive
  const defaultThreads = Math.min(2, maxRecommendedThreads);
  return {
    cpuModel: cpus[0]?.model?.trim() || "Unknown CPU",
    logicalCores,
    physicalCoresHint: Math.max(1, Math.floor(logicalCores / 2)),
    defaultThreads,
    maxRecommendedThreads,
    defaultHashMb: 128,
  };
}

class StockfishManager {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private version = "Stockfish";
  private exePath: string | null = null;
  private source: string | null = null;
  private stdoutBuffer = "";
  private isReady = false;
  private readyWaiters: Array<() => void> = [];
  private activeSearch: ActiveSearch | null = null;
  private searchSeq = 0;
  private currentThreads = 0;
  private currentHashMb = 0;
  private currentMultiPV = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private hooksInstalled = false;
  private activeJobLabel: string | null = null;
  private searchQueue: Promise<void> = Promise.resolve();

  private installExitHooks() {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;
    const cleanup = () => {
      this.killProcess();
    };
    process.once("exit", cleanup);
    process.once("SIGINT", () => {
      cleanup();
      process.exit(0);
    });
    process.once("SIGTERM", () => {
      cleanup();
      process.exit(0);
    });
  }

  public getStatus(): EngineStatus {
    const binary = detectStockfishBinary();
    const thermal = getThermalDefaults();
    return {
      available: Boolean(binary),
      backend: binary ? "native" : "wasm",
      version: this.proc ? this.version : binary?.version || "Stockfish 19 Lite (WASM)",
      exePath: binary?.exePath ?? null,
      source: binary?.source ?? "browser-wasm",
      cpuModel: thermal.cpuModel,
      logicalCores: thermal.logicalCores,
      physicalCoresHint: thermal.physicalCoresHint,
      defaultThreads: thermal.defaultThreads,
      maxRecommendedThreads: thermal.maxRecommendedThreads,
      defaultHashMb: thermal.defaultHashMb,
      running: Boolean(this.proc && !this.proc.killed),
      busy: Boolean(this.activeSearch),
      activeJob: this.activeJobLabel,
    };
  }

  private resetIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.idleTimer = setTimeout(() => {
      if (!this.activeSearch) {
        this.killProcess();
      }
    }, IDLE_TIMEOUT_MS);
    if (typeof this.idleTimer.unref === "function") {
      this.idleTimer.unref();
    }
  }

  public killProcess() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.activeSearch) {
      this.activeSearch.cancelled = true;
      if (!this.activeSearch.resolved) {
        this.activeSearch.resolved = true;
        this.activeSearch.reject(new Error("Analysis cancelled"));
      }
      this.activeSearch = null;
    }
    this.activeJobLabel = null;
    this.isReady = false;
    this.readyWaiters = [];
    if (this.proc) {
      const p = this.proc;
      this.proc = null;
      try {
        p.stdin.write("stop\nquit\n");
      } catch {
        // ignore broken pipe
      }
      setTimeout(() => {
        try {
          if (!p.killed) p.kill("SIGKILL");
        } catch {
          // ignore
        }
      }, 250).unref?.();
    }
  }

  public async startNewGame(): Promise<void> {
    await this.ensureStarted();
    this.send("ucinewgame");
    await this.waitForReady();
  }

  public stopCurrent(label?: string) {
    if (label && this.activeJobLabel && this.activeJobLabel !== label) {
      return;
    }
    if (this.activeSearch) {
      this.activeSearch.cancelled = true;
      this.send("stop");
      if (!this.activeSearch.resolved) {
        this.activeSearch.resolved = true;
        this.activeSearch.reject(new Error("Analysis cancelled"));
      }
      this.activeSearch = null;
    }
    this.activeJobLabel = null;
    this.resetIdleTimer();
  }

  private send(cmd: string) {
    if (this.proc && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(`${cmd}\n`);
      } catch {
        // ignore write errors during shutdown
      }
    }
  }

  private waitForReady(timeoutMs = 10000): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.readyWaiters = this.readyWaiters.filter((fn) => fn !== onReady);
        reject(new Error("Stockfish timed out waiting for readyok"));
      }, timeoutMs);
      const onReady = () => {
        clearTimeout(timer);
        resolve();
      };
      this.readyWaiters.push(onReady);
      this.send("isready");
    });
  }

  private async ensureStarted(): Promise<void> {
    this.installExitHooks();
    if (this.proc && !this.proc.killed && this.isReady) {
      return;
    }
    const binary = detectStockfishBinary();
    if (!binary) {
      throw new Error("Stockfish binary not found. Run setup to install Stockfish 19.");
    }
    this.killProcess();
    this.exePath = binary.exePath;
    this.version = binary.version;
    this.source = binary.source;
    this.stdoutBuffer = "";
    this.currentThreads = 0;
    this.currentHashMb = 0;
    this.currentMultiPV = 0;

    const proc = spawn(/*turbopackIgnore: true*/ binary.exePath, [], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.proc = proc;

    proc.stdout.on("data", (chunk: Buffer) => this.handleStdout(chunk.toString("utf8")));
    proc.stderr.on("data", () => {
      // suppress noisy stderr
    });
    proc.on("exit", () => {
      if (this.proc === proc) {
        this.proc = null;
        this.isReady = false;
        if (this.activeSearch && !this.activeSearch.resolved) {
          this.activeSearch.resolved = true;
          this.activeSearch.reject(new Error("Stockfish process exited unexpectedly"));
          this.activeSearch = null;
        }
      }
    });
    proc.on("error", () => {
      if (this.proc === proc) {
        this.proc = null;
        this.isReady = false;
      }
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Stockfish UCI handshake timed out")), 10000);
      const check = () => {
        if (this.isReady) {
          clearTimeout(timer);
          resolve();
        } else {
          setTimeout(check, 25);
        }
      };
      this.send("uci");
      check();
    });

    await this.waitForReady();
    this.resetIdleTimer();
  }

  private async applyOptions(threads: number, hashMb: number, multiPV: number) {
    const thermal = getThermalDefaults();
    const safeThreads = Math.max(1, Math.min(thermal.maxRecommendedThreads, Math.round(threads)));
    const safeHash = Math.max(16, Math.min(256, Math.round(hashMb)));
    const safeMultiPV = Math.max(1, Math.min(5, Math.round(multiPV)));

    let changed = false;
    // IMPORTANT: Stockfish docs require setting Hash AFTER Threads
    if (this.currentThreads !== safeThreads) {
      this.send(`setoption name Threads value ${safeThreads}`);
      this.currentThreads = safeThreads;
      changed = true;
    }
    if (this.currentHashMb !== safeHash) {
      this.send(`setoption name Hash value ${safeHash}`);
      this.currentHashMb = safeHash;
      changed = true;
    }
    if (this.currentMultiPV !== safeMultiPV) {
      this.send(`setoption name MultiPV value ${safeMultiPV}`);
      this.currentMultiPV = safeMultiPV;
      changed = true;
    }
    if (changed) {
      await this.waitForReady();
    }
  }

  private handleStdout(chunk: string) {
    this.stdoutBuffer += chunk;
    const lines = this.stdoutBuffer.split(/\r?\n/);
    this.stdoutBuffer = lines.pop() ?? "";

    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;

      if (line.startsWith("id name ")) {
        this.version = line.slice("id name ".length).trim();
        continue;
      }
      if (line === "uciok") {
        this.isReady = true;
        continue;
      }
      if (line === "readyok") {
        const waiters = this.readyWaiters.splice(0);
        for (const fn of waiters) fn();
        continue;
      }
      if (line.startsWith("info string CRITICAL ERROR")) {
        if (this.activeSearch && !this.activeSearch.resolved) {
          this.activeSearch.resolved = true;
          this.activeSearch.reject(new Error(line));
          this.activeSearch = null;
        }
        continue;
      }

      const search = this.activeSearch;
      if (!search || search.cancelled) continue;

      if (line.startsWith("info ")) {
        this.parseInfoLine(line, search);
      } else if (line.startsWith("bestmove ")) {
        const parts = line.split(/\s+/);
        const bm = parts[1];
        search.bestMoveUci = bm && bm !== "(none)" ? bm : null;
        const evaluation = this.buildEvaluation(search);
        search.resolved = true;
        this.activeSearch = null;
        this.resetIdleTimer();
        search.resolve(evaluation);
      }
    }
  }

  private parseInfoLine(line: string, search: ActiveSearch) {
    if (!line.includes(" score ") || !line.includes(" pv ")) return;
    if (line.includes(" upperbound") || line.includes(" lowerbound")) return;

    const tokens = line.split(/\s+/);
    let depth = 0;
    let seldepth: number | undefined;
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
      else if (t === "seldepth" && i + 1 < tokens.length) seldepth = parseInt(tokens[++i], 10);
      else if (t === "multipv" && i + 1 < tokens.length) multipv = parseInt(tokens[++i], 10);
      else if (t === "nodes" && i + 1 < tokens.length) nodes = parseInt(tokens[++i], 10);
      else if (t === "nps" && i + 1 < tokens.length) nps = parseInt(tokens[++i], 10);
      else if (t === "time" && i + 1 < tokens.length) timeMs = parseInt(tokens[++i], 10);
      else if (t === "score" && i + 2 < tokens.length) {
        const kind = tokens[++i];
        const val = parseInt(tokens[++i], 10);
        // UCI always reports from side-to-move perspective; convert to White perspective!
        const flip = search.sideToMove === "b" ? -1 : 1;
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

    if (depth <= 0 || pvUci.length === 0) return;

    const existing = search.linesByPv.get(multipv);
    if (!existing || depth >= existing.depth) {
      search.linesByPv.set(multipv, {
        multipv,
        depth,
        seldepth,
        scoreCp,
        mate,
        pvUci,
        pvSan: [], // converted lazily in buildEvaluation
        nodes,
        nps,
        timeMs,
      });

      if (multipv === 1 && search.onProgress) {
        search.onProgress(depth, this.buildEvaluation(search));
      }
    }
  }

  private buildEvaluation(search: ActiveSearch): PositionEvaluation {
    const lines = Array.from(search.linesByPv.values())
      .sort((a, b) => a.multipv - b.multipv)
      .slice(0, search.multiPV)
      .map((l) => ({
        ...l,
        pvSan: pvUciToSan(search.fen, l.pvUci, 8),
      }));
    const top = lines[0];
    const scoreCp = top?.scoreCp ?? null;
    const mate = top?.mate ?? null;
    const maxDepth = lines.reduce((m, l) => Math.max(m, l.depth), 0);

    return {
      fen: search.fen,
      ply: search.ply,
      depth: maxDepth,
      multiPV: search.multiPV,
      lines,
      bestMoveUci: search.bestMoveUci ?? top?.pvUci[0] ?? null,
      scoreCp,
      mate,
      winPctWhite: evalToWinPercent(scoreCp, mate),
    };
  }

  /**
   * Evaluates a single chess position cleanly. Validates FEN with chess.js first
   * to prevent Stockfish 19 strict-mode termination.
   */
  public evaluatePosition(args: {
    fen: string;
    ply: number;
    depth: number;
    multiPV: number;
    threads?: number;
    hashMb?: number;
    signal?: AbortSignal;
    jobLabel?: string;
    onProgress?: (depth: number, ev: PositionEvaluation) => void;
    preemptPrevious?: boolean;
  }): Promise<PositionEvaluation> {
    // Immediate validation for terminal positions & SF 19 strict FEN compliance
    let chess: Chess;
    try {
      chess = new Chess(args.fen);
    } catch {
      return Promise.reject(new Error("Invalid FEN position."));
    }

    if (chess.isGameOver()) {
      let mate: number | null = null;
      let scoreCp: number | null = 0;
      if (chess.isCheckmate()) {
        // Side to move is checkmated
        mate = chess.turn() === "w" ? -1 : 1;
        scoreCp = null;
      }
      const ev: PositionEvaluation = {
        fen: chess.fen(),
        ply: args.ply,
        depth: args.depth,
        multiPV: args.multiPV,
        lines: [],
        bestMoveUci: null,
        scoreCp,
        mate,
        winPctWhite: chess.isCheckmate() ? (chess.turn() === "w" ? 0.1 : 99.9) : 50,
      };
      return Promise.resolve(ev);
    }

    if (args.preemptPrevious && this.activeSearch) {
      this.stopCurrent();
    }

    const run = async (): Promise<PositionEvaluation> => {
      if (args.signal?.aborted) {
        throw new Error("Analysis cancelled");
      }
      const thermal = getThermalDefaults();
      const threads = args.threads ?? thermal.defaultThreads;
      const hashMb = args.hashMb ?? thermal.defaultHashMb;

      await this.ensureStarted();
      if (args.signal?.aborted) throw new Error("Analysis cancelled");

      this.activeJobLabel = args.jobLabel ?? "analysis";
      await this.applyOptions(threads, hashMb, args.multiPV);
      if (args.signal?.aborted) throw new Error("Analysis cancelled");

      const id = ++this.searchSeq;
      const canonicalFen = chess.fen();
      const sideToMove = chess.turn();

      return new Promise<PositionEvaluation>((resolve, reject) => {
        const search: ActiveSearch = {
          id,
          fen: canonicalFen,
          ply: args.ply,
          sideToMove,
          targetDepth: args.depth,
          multiPV: args.multiPV,
          linesByPv: new Map(),
          bestMoveUci: null,
          cancelled: false,
          resolved: false,
          onProgress: args.onProgress,
          resolve: (ev) => {
            args.signal?.removeEventListener("abort", onAbort);
            resolve(ev);
          },
          reject: (err) => {
            args.signal?.removeEventListener("abort", onAbort);
            reject(err);
          },
        };

        const onAbort = () => {
          if (this.activeSearch?.id === id) {
            search.cancelled = true;
            this.send("stop");
            if (!search.resolved) {
              search.resolved = true;
              this.activeSearch = null;
              search.reject(new Error("Analysis cancelled"));
            }
          }
        };

        args.signal?.addEventListener("abort", onAbort, { once: true });

        this.activeSearch = search;
        if (this.idleTimer) {
          clearTimeout(this.idleTimer);
          this.idleTimer = null;
        }
        this.send(`position fen ${canonicalFen}`);
        this.send(`go depth ${args.depth}`);
      });
    };

    const next = this.searchQueue.then(run, run);
    this.searchQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  public setJobLabel(label: string | null) {
    this.activeJobLabel = label;
  }
}

declare global {
  var __chessleyStockfishManager: StockfishManager | undefined;
}

export function getStockfishManager(): StockfishManager {
  if (!globalThis.__chessleyStockfishManager) {
    globalThis.__chessleyStockfishManager = new StockfishManager();
  }
  return globalThis.__chessleyStockfishManager;
}
