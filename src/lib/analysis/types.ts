import type { EngineLine } from "@/lib/engine/types";

export type MoveClassification =
  | "book"
  | "brilliant"
  | "great"
  | "tricky"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder";

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  badgeBg: string;
  description: string;
  /** Whether this category is shown in the compact overview table by default */
  primary: boolean;
}

export const CLASSIFICATION_ORDER: MoveClassification[] = [
  "brilliant",
  "great",
  "tricky",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    id: "brilliant",
    label: "Brilliant",
    symbol: "!!",
    color: "#0d9488",
    bgClass: "bg-teal-50",
    textClass: "text-teal-700",
    borderClass: "border-teal-200",
    badgeBg: "#0d9488",
    description: "A sound piece sacrifice that is among the best moves",
    primary: true,
  },
  great: {
    id: "great",
    label: "Great",
    symbol: "!",
    color: "#2563eb",
    bgClass: "bg-blue-50",
    textClass: "text-blue-700",
    borderClass: "border-blue-200",
    badgeBg: "#2563eb",
    description: "The only strong move or a game-changing find",
    primary: true,
  },
  tricky: {
    id: "tricky",
    label: "Tricky",
    symbol: "!?",
    color: "#7c3aed",
    bgClass: "bg-violet-50",
    textClass: "text-violet-700",
    borderClass: "border-violet-200",
    badgeBg: "#7c3aed",
    description: "Creates a practical threat or tactical trap for your opponent",
    primary: false,
  },
  best: {
    id: "best",
    label: "Best",
    symbol: "★",
    color: "#16a34a",
    bgClass: "bg-emerald-50",
    textClass: "text-emerald-700",
    borderClass: "border-emerald-200",
    badgeBg: "#16a34a",
    description: "The engine's top choice",
    primary: true,
  },
  excellent: {
    id: "excellent",
    label: "Excellent",
    symbol: "✓",
    color: "#65a30d",
    bgClass: "bg-lime-50",
    textClass: "text-lime-700",
    borderClass: "border-lime-200",
    badgeBg: "#65a30d",
    description: "Almost as good as the best move",
    primary: false,
  },
  good: {
    id: "good",
    label: "Good",
    symbol: "○",
    color: "#5b8a48",
    bgClass: "bg-green-50/70",
    textClass: "text-green-800",
    borderClass: "border-green-200/80",
    badgeBg: "#6b8f5e",
    description: "A solid move, though slightly less accurate",
    primary: false,
  },
  book: {
    id: "book",
    label: "Book",
    symbol: "B",
    color: "#a16207",
    bgClass: "bg-amber-50/80",
    textClass: "text-amber-800",
    borderClass: "border-amber-200",
    badgeBg: "#a16207",
    description: "Standard opening theory",
    primary: false,
  },
  inaccuracy: {
    id: "inaccuracy",
    label: "Inaccuracy",
    symbol: "?!",
    color: "#ca8a04",
    bgClass: "bg-yellow-50",
    textClass: "text-yellow-800",
    borderClass: "border-yellow-200",
    badgeBg: "#ca8a04",
    description: "A weak move that gives the opponent a slight edge",
    primary: false,
  },
  mistake: {
    id: "mistake",
    label: "Mistake",
    symbol: "?",
    color: "#ea580c",
    bgClass: "bg-orange-50",
    textClass: "text-orange-700",
    borderClass: "border-orange-200",
    badgeBg: "#ea580c",
    description: "A bad move that noticeably worsens your position",
    primary: true,
  },
  miss: {
    id: "miss",
    label: "Miss",
    symbol: "×",
    color: "#e11d48",
    bgClass: "bg-rose-50",
    textClass: "text-rose-700",
    borderClass: "border-rose-200",
    badgeBg: "#e11d48",
    description: "Missed an opportunity to punish an opponent's error",
    primary: true,
  },
  blunder: {
    id: "blunder",
    label: "Blunder",
    symbol: "??",
    color: "#dc2626",
    bgClass: "bg-red-50",
    textClass: "text-red-700",
    borderClass: "border-red-200",
    badgeBg: "#dc2626",
    description: "A serious mistake losing material or the game",
    primary: true,
  },
};

export type GamePhase = "opening" | "middlegame" | "endgame";

export interface CoachingNote {
  headline: string;
  explanation: string;
  motif: string;
  severity: "positive" | "neutral" | "warning" | "critical";
  bestMoveSan?: string;
  bestMoveUci?: string;
}

export interface AnalyzedMove {
  ply: number; // 1-indexed (ply 0 is starting position)
  moveNumber: number;
  color: "w" | "b";
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  scoreCpAfter: number | null;
  mateAfter: number | null;
  winPctWhiteAfter: number;
  /** Win% from the mover's perspective before and after the move */
  winPctBeforeMover: number;
  winPctAfterMover: number;
  /** Expected points lost in [0, 1] */
  epLoss: number;
  /** Accuracy score in [0, 100] */
  accuracy: number;
  classification: MoveClassification;
  phase: GamePhase;
  opening?: { eco: string; name: string };
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  pvLinesBefore: EngineLine[];
  pvLinesAfter: EngineLine[];
  coaching: CoachingNote | null;
  isKeyMoment: boolean;
}

export interface PhaseRating {
  phase: GamePhase;
  label: string;
  present: boolean;
  startPly: number;
  endPly: number;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  whiteGrade: string;
  blackGrade: string;
  whiteBadge: MoveClassification;
  blackBadge: MoveClassification;
}

export interface ImprovementTakeaway {
  area: "Opening" | "Tactics" | "Endgame";
  title: string;
  detail: string;
  relatedPly: number | null;
  severity: "good" | "focus" | "urgent";
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteGameRating: number;
  blackGameRating: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  phases: PhaseRating[];
  opening: { eco: string; name: string } | null;
  takeaways: {
    w: ImprovementTakeaway[];
    b: ImprovementTakeaway[];
  };
}

export interface CachedGameAnalysis {
  cacheKey: string;
  depth: number;
  analyzedAt: string;
  engineVersion: string;
  positions: import("@/lib/engine/types").PositionEvaluation[];
}
