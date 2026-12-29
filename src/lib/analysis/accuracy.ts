/**
 * Move-by-move and overall Game Accuracy formulas adapted from Lichess's
 * documented CAPS-aligned model:
 *
 *   Accuracy% = 103.1668 * exp(-0.04354 * max(0, winPctBefore - winPctAfter)) - 3.1669
 *
 * Overall game accuracy = average of:
 *   1. Volatility-weighted mean (sliding window std-dev of White Win%)
 *   2. Harmonic mean of move accuracies
 */

import type { AnalyzedMove, MoveClassification } from "@/lib/analysis/types";

export function computeMoveAccuracy(winPctBeforeMover: number, winPctAfterMover: number): number {
  const drop = Math.max(0, winPctBeforeMover - winPctAfterMover);
  if (drop < 0.01) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0.5;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Computes overall accuracy [0, 100] for a single player given the full game's
 * White win-probability series (ply 0..N) and that player's analyzed moves.
 */
export function computeGameAccuracy(winSeriesWhite: number[], playerMoves: AnalyzedMove[]): number {
  if (playerMoves.length === 0) return 100;

  // Exclude pure book moves from dragging or inflating accuracy if there are non-book moves,
  // while still crediting accuracy gracefully if the whole game is book.
  const scored = playerMoves.filter((m) => m.classification !== "book");
  const target = scored.length > 0 ? scored : playerMoves;

  const totalPlies = Math.max(2, winSeriesWhite.length - 1);
  const windowSize = Math.max(2, Math.min(8, Math.round(totalPlies / 10)));

  let weightedSum = 0;
  let totalWeight = 0;
  let harmonicDenom = 0;

  for (const move of target) {
    const startIdx = Math.max(0, move.ply - Math.floor(windowSize / 2));
    const endIdx = Math.min(winSeriesWhite.length, startIdx + windowSize);
    const slice = winSeriesWhite.slice(startIdx, endIdx);
    const volatility = Math.max(0.5, Math.min(12, stdDev(slice)));

    weightedSum += move.accuracy * volatility;
    totalWeight += volatility;

    // Floor tiny accuracies at 1 to keep harmonic mean numerically stable
    harmonicDenom += 1 / Math.max(1, move.accuracy);
  }

  const volatilityWeightedMean = totalWeight > 0 ? weightedSum / totalWeight : 0;
  const harmonicMean = target.length / harmonicDenom;
  const combined = (volatilityWeightedMean + harmonicMean) / 2;

  return Math.round(Math.max(0, Math.min(100, combined)) * 10) / 10;
}

export function accuracyToGrade(acc: number | null): { grade: string; badge: MoveClassification } {
  if (acc === null) return { grade: "—", badge: "good" };
  if (acc >= 94) return { grade: "Brilliant", badge: "brilliant" };
  if (acc >= 88) return { grade: "Great", badge: "great" };
  if (acc >= 80) return { grade: "Good", badge: "best" };
  if (acc >= 70) return { grade: "Solid", badge: "good" };
  if (acc >= 58) return { grade: "Inconsistent", badge: "inaccuracy" };
  if (acc >= 45) return { grade: "Mistake-prone", badge: "mistake" };
  return { grade: "Needs Work", badge: "blunder" };
}
