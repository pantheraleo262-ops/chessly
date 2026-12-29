import { Chess } from "chess.js";
import type { AnalyzedMove, GamePhase, PhaseRating } from "@/lib/analysis/types";
import { accuracyToGrade, computeGameAccuracy } from "@/lib/analysis/accuracy";

const PIECE_VALUES: Record<string, number> = {
  p: 0,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function nonPawnMaterial(fen: string): { white: number; black: number; queens: number; total: number } {
  const chess = new Chess(fen);
  const board = chess.board();
  let white = 0;
  let black = 0;
  let queens = 0;
  for (const row of board) {
    for (const sq of row) {
      if (!sq) continue;
      if (sq.type === "q") queens += 1;
      const v = PIECE_VALUES[sq.type] ?? 0;
      if (sq.color === "w") white += v;
      else black += v;
    }
  }
  return { white, black, queens, total: white + black };
}

/**
 * Assigns each ply to opening, middlegame, or endgame using:
 *  - Opening book exit (or ply threshold / castling+development)
 *  - Non-pawn material <= 13 per side (or queenless low material) for Endgame
 */
export function detectPhases(fens: string[], lastBookPly: number): GamePhase[] {
  const totalPlies = Math.max(0, fens.length - 1);
  const phases: GamePhase[] = new Array(totalPlies + 1).fill("opening");

  const openingEnd = Math.max(
    lastBookPly,
    Math.min(totalPlies, lastBookPly > 0 ? Math.min(24, lastBookPly + 2) : 16),
  );

  let enteredEndgame = false;
  for (let ply = 1; ply <= totalPlies; ply++) {
    if (ply <= openingEnd && ply <= 26) {
      phases[ply] = "opening";
      continue;
    }
    const mat = nonPawnMaterial(fens[ply]);
    const isEndgame =
      enteredEndgame ||
      (ply >= 20 &&
        ((mat.queens === 0 && mat.white <= 13 && mat.black <= 13) ||
          (mat.white <= 11 && mat.black <= 11)));
    if (isEndgame) {
      enteredEndgame = true;
      phases[ply] = "endgame";
    } else {
      phases[ply] = "middlegame";
    }
  }

  return phases;
}

export function buildPhaseRatings(
  moves: AnalyzedMove[],
  winSeriesWhite: number[],
): PhaseRating[] {
  const definitions: { phase: GamePhase; label: string }[] = [
    { phase: "opening", label: "Opening" },
    { phase: "middlegame", label: "Middlegame" },
    { phase: "endgame", label: "Endgame" },
  ];

  return definitions.map(({ phase, label }) => {
    const phaseMoves = moves.filter((m) => m.phase === phase);
    if (phaseMoves.length === 0) {
      return {
        phase,
        label,
        present: false,
        startPly: 0,
        endPly: 0,
        whiteAccuracy: null,
        blackAccuracy: null,
        whiteGrade: "—",
        blackGrade: "—",
        whiteBadge: "good",
        blackBadge: "good",
      };
    }

    const whiteMoves = phaseMoves.filter((m) => m.color === "w");
    const blackMoves = phaseMoves.filter((m) => m.color === "b");
    const wAcc = whiteMoves.length > 0 ? computeGameAccuracy(winSeriesWhite, whiteMoves) : null;
    const bAcc = blackMoves.length > 0 ? computeGameAccuracy(winSeriesWhite, blackMoves) : null;
    const wGrade = accuracyToGrade(wAcc);
    const bGrade = accuracyToGrade(bAcc);

    return {
      phase,
      label,
      present: true,
      startPly: phaseMoves[0].ply,
      endPly: phaseMoves[phaseMoves.length - 1].ply,
      whiteAccuracy: wAcc,
      blackAccuracy: bAcc,
      whiteGrade: wGrade.grade,
      blackGrade: bGrade.grade,
      whiteBadge: wGrade.badge,
      blackBadge: bGrade.badge,
    };
  });
}

/**
 * Estimates single-game performance Elo rating from player accuracy and baseline rating.
 * Anchored around player's actual rating (or 1500 if unrated) so games that exceed expectations
 * score higher and blunder-heavy games score lower—matching Chess.com's Game Rating concept.
 */
export function estimateGameRating(
  accuracy: number,
  playerElo?: number | null,
  opponentElo?: number | null,
  result?: "win" | "draw" | "loss",
): number {
  const baseElo = playerElo && playerElo > 400 ? playerElo : 1500;
  // Expected accuracy rises smoothly with rating (~55% at 600, ~78% at 1500, ~90% at 2400)
  const expectedAcc = Math.max(45, Math.min(93, 45 + (baseElo - 400) * 0.024));
  const accDelta = accuracy - expectedAcc;

  let eloDelta = accDelta * 22;
  if (result === "win") eloDelta += 65;
  else if (result === "loss") eloDelta -= 65;

  // Gently blend opponent strength if available
  if (opponentElo && opponentElo > 400) {
    eloDelta += (opponentElo - baseElo) * 0.12;
  }

  const raw = baseElo + eloDelta;
  // Round to nearest 50 like Chess.com's Game Rating display
  const rounded = Math.round(raw / 50) * 50;
  return Math.max(100, Math.min(3500, rounded));
}
