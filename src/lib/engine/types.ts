export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  /** Score from White's perspective in centipawns (null when forced mate) */
  scoreCp: number | null;
  /** Mate in N from White's perspective (+N = White mates, -N = Black mates) */
  mate: number | null;
  /** Best move sequence in UCI format (e.g. ["e2e4", "e7e5"]) */
  pvUci: string[];
  /** Best move sequence converted to SAN using chess.js */
  pvSan: string[];
  nodes: number;
  nps: number;
  timeMs: number;
}

export interface PositionEvaluation {
  fen: string;
  ply: number;
  depth: number;
  multiPV: number;
  lines: EngineLine[];
  bestMoveUci: string | null;
  /** Convenience top score from White's perspective */
  scoreCp: number | null;
  mate: number | null;
  /** Win probability for White in [0, 100] */
  winPctWhite: number;
}

export interface EngineSettings {
  threads: number;
  hashMb: number;
  reviewDepth: 12 | 16 | 20;
  exploreDepth: number;
}

export interface EngineStatus {
  available: boolean;
  backend: "native" | "wasm" | "none";
  version: string;
  exePath: string | null;
  source: string | null;
  cpuModel: string;
  logicalCores: number;
  physicalCoresHint: number;
  defaultThreads: number;
  maxRecommendedThreads: number;
  defaultHashMb: number;
  running: boolean;
  busy: boolean;
  activeJob: string | null;
}

export type AnalyzeGameEvent =
  | { type: "start"; totalPositions: number; depth: number; threads: number; hashMb: number; version: string }
  | { type: "position"; index: number; total: number; evaluation: PositionEvaluation; pass?: 1 | 2 }
  | { type: "progress"; index: number; total: number; ply: number; currentDepth: number; targetDepth: number; pass?: 1 | 2 }
  | { type: "complete"; elapsedMs: number; totalPositions: number }
  | { type: "cancelled" }
  | { type: "error"; message: string };

export type ExploreEvent =
  | { type: "update"; evaluation: PositionEvaluation; isFinal: boolean }
  | { type: "cancelled" }
  | { type: "error"; message: string };
