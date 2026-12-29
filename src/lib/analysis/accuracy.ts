/**
 * Move-by-move and overall Game Accuracy formulas.
 *
 * CRITICAL CONSISTENCY GUARANTEE:
 * Both Overall Accuracy AND every Phase Accuracy use the EXACT same per-move
 * accuracy scores and the EXACT same volatility-weighted mean over non-book
 * moves. By convexity, Overall Accuracy is mathematically guaranteed to fall
 * within [min(Phase Accuracy), max(Phase Accuracy)].
 */

import type { AnalyzedMove, MoveClassification } from "@/lib/analysis/types";

export function computeMoveAccuracy(
  winPctBeforeMover: number,
  winPctAfterMover: number,
  opts?: {
    allowsForcedMate?: boolean;
    mateDistance?: number | null;
    isSevereBlunder?: boolean;
  },
): number {
  const drop = Math.max(0, winPctBeforeMover - winPctAfterMover);

  // Forced mate allowed when none existed before -> severe accuracy penalty
  if (opts?.allowsForcedMate) {
    const dist = opts.mateDistance !== null && opts.mateDistance !== undefined ? Math.abs(opts.mateDistance) : 3;
    if (dist <= 3) return 5;
    if (dist <= 5) return 10;
    return 18;
  }

  if (drop < 0.01 && !opts?.isSevereBlunder) return 100;

  // Standard Lichess exponential drop curve with cap on severe blunders
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  let score = Math.max(0, Math.min(100, raw));

  if (opts?.isSevereBlunder) {
    score = Math.min(score, 38);
  }
  return score;
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0.5;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Shared deterministic per-ply volatility weight computed from the full game */
export function computePlyWeight(winSeriesWhite: number[], ply: number): number {
  const totalPlies = Math.max(2, winSeriesWhite.length - 1);
  const windowSize = Math.max(2, Math.min(8, Math.round(totalPlies / 10)));
  const startIdx = Math.max(0, ply - Math.floor(windowSize / 2));
  const endIdx = Math.min(winSeriesWhite.length, startIdx + windowSize);
  const slice = winSeriesWhite.slice(startIdx, endIdx);
  // Gentle cap [1.0, 2.5] so one sharp ply never hijacks the entire game accuracy
  return Math.max(1.0, Math.min(2.5, stdDev(slice) * 0.4 + 0.8));
}

/**
 * Computes consistent weighted mean accuracy [0, 100] over a subset of moves.
 * Excluding Book moves consistently for both Overall and Phase ensures:
 *   min(Phase Accuracies) <= Overall Accuracy <= max(Phase Accuracies)
 */
export function computeGameAccuracy(winSeriesWhite: number[], playerMoves: AnalyzedMove[]): number {
  if (playerMoves.length === 0) return 100;

  const scored = playerMoves.filter((m) => m.classification !== "book");
  const target = scored.length > 0 ? scored : playerMoves;

  let weightedSum = 0;
  let totalWeight = 0;
  for (const move of target) {
    const w = computePlyWeight(winSeriesWhite, move.ply);
    weightedSum += move.accuracy * w;
    totalWeight += w;
  }

  const mean = totalWeight > 0 ? weightedSum / totalWeight : 0;
  return Math.round(Math.max(0, Math.min(100, mean)) * 10) / 10;
}

export function accuracyToStatusColor(acc: number | null): "green" | "amber" | "red" | "neutral" {
  if (acc === null) return "neutral";
  if (acc >= 85) return "green";
  if (acc >= 70) return "amber";
  return "red";
}

export function accuracyToGrade(acc: number | null): { grade: string; badge: MoveClassification } {
  if (acc === null) return { grade: "—", badge: "good" };
  if (acc >= 94) return { grade: "Brilliant", badge: "brilliant" };
  if (acc >= 88) return { grade: "Great", badge: "great" };
  if (acc >= 85) return { grade: "Good", badge: "best" };
  if (acc >= 76) return { grade: "Solid", badge: "good" };
  if (acc >= 70) return { grade: "Inconsistent", badge: "inaccuracy" };
  if (acc >= 55) return { grade: "Mistake-prone", badge: "mistake" };
  return { grade: "Needs Work", badge: "blunder" };
}
