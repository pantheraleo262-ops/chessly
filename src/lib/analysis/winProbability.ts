/**
 * Centipawn -> Win Probability conversion using Lichess's publicly documented
 * logistic model fitted to competitive games.
 *
 * Win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 */

const CP_COEFF = -0.00368208;

export function cpToWinPercent(cp: number): number {
  const clamped = Math.max(-4000, Math.min(4000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(CP_COEFF * clamped)) - 1);
}

/**
 * Converts a White-perspective evaluation (centipawns or mate-in-N) to White's
 * Win Probability in [0, 100].
 */
export function evalToWinPercent(scoreCp: number | null, mate: number | null): number {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) return 50;
    // Smoothly approach 100% / 0% as mate gets shorter
    const absM = Math.max(1, Math.abs(mate));
    const offset = Math.min(2.5, absM * 0.12);
    return mate > 0 ? Math.max(95.5, 99.9 - offset) : Math.min(4.5, 0.1 + offset);
  }
  if (scoreCp === null || scoreCp === undefined) return 50;
  return cpToWinPercent(scoreCp);
}

/** Win probability from the specified side's perspective */
export function sideWinPercent(winPctWhite: number, color: "w" | "b"): number {
  return color === "w" ? winPctWhite : 100 - winPctWhite;
}

/** Expected points in [0, 1] */
export function toExpectedPoints(winPct: number): number {
  return Math.max(0, Math.min(1, winPct / 100));
}

/** Format evaluation from White's perspective for EvalBar and labels (e.g., "+1.8", "-0.4", "M3") */
export function formatEvalScore(scoreCp: number | null, mate: number | null): string {
  if (mate !== null && mate !== undefined) {
    if (mate === 0) return "0.0";
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (scoreCp === null || scoreCp === undefined) return "0.0";
  const pawns = scoreCp / 100;
  if (Math.abs(pawns) < 0.05) return "0.0";
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(1)}`;
}

/** Numeric score in pawns (capped) for graphing advantage curves smoothly */
export function evalToGraphValue(scoreCp: number | null, mate: number | null): number {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? 10 : -10;
  }
  if (scoreCp === null || scoreCp === undefined) return 0;
  return Math.max(-10, Math.min(10, scoreCp / 100));
}
