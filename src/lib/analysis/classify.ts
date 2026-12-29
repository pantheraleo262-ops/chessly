/**
 * Chess.com Classification V2 move classifier (all 11 official tiers):
 *   Book, Brilliant (!!), Great (!), Tricky (!?), Best, Excellent, Good,
 *   Inaccuracy (?!), Mistake (?), Miss (×), Blunder (??)
 */
import { Chess, type Square, type PieceSymbol } from "chess.js";
import type { EngineLine, PositionEvaluation } from "@/lib/engine/types";
import type { MoveClassification } from "@/lib/analysis/types";
import { evalToWinPercent, sideWinPercent, toExpectedPoints } from "@/lib/analysis/winProbability";
import { computeMoveAccuracy } from "@/lib/analysis/accuracy";

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

function materialSum(chess: Chess, color: "w" | "b"): number {
  let sum = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (sq && sq.color === color && sq.type !== "k") {
        sum += PIECE_VALUE[sq.type];
      }
    }
  }
  return sum;
}

/** Detect if a move offers a piece sacrifice (leaves a piece >= 3 en prise or trades down soundly) */
export function detectPieceSacrifice(
  fenBefore: string,
  moveUci: string,
  pvAfter?: EngineLine,
): { isSacrifice: boolean; sacrificedPiece: PieceSymbol | null } {
  const chess = new Chess(fenBefore);
  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;
  const promotion = moveUci.length > 4 ? (moveUci[4] as PieceSymbol) : undefined;

  const movingPiece = chess.get(from);
  if (!movingPiece) return { isSacrifice: false, sacrificedPiece: null };

  const moverColor = movingPiece.color;
  const oppColor: "w" | "b" = moverColor === "w" ? "b" : "w";

  let moved;
  try {
    moved = chess.move({ from, to, promotion });
  } catch {
    return { isSacrifice: false, sacrificedPiece: null };
  }
  if (!moved) return { isSacrifice: false, sacrificedPiece: null };

  const capturedVal = moved.captured ? PIECE_VALUE[moved.captured] : 0;
  const movedVal = PIECE_VALUE[moved.piece];

  // Check if the destination piece (value >= 3) is attacked by a cheaper piece or undefended
  const oppAttackers = chess.attackers(to, oppColor);
  const ownDefenders = chess.attackers(to, moverColor);

  if (movedVal >= 3 && oppAttackers.length > 0) {
    const minAttackerVal = Math.min(
      ...oppAttackers.map((sq) => {
        const p = chess.get(sq);
        return p ? PIECE_VALUE[p.type] : 99;
      }),
    );
    const leavesEnPrise =
      (ownDefenders.length === 0 && movedVal > capturedVal) ||
      (minAttackerVal < movedVal && movedVal - capturedVal >= 2);
    if (leavesEnPrise) {
      return { isSacrifice: true, sacrificedPiece: moved.piece };
    }
  }

  // Also check if another valuable piece (>= 3) was intentionally left hanging
  const matBefore = materialSum(new Chess(fenBefore), moverColor) - materialSum(new Chess(fenBefore), oppColor);
  if (pvAfter && pvAfter.pvUci.length >= 1) {
    const sim = new Chess(chess.fen());
    const oppReply = pvAfter.pvUci[0];
    try {
      const m = sim.move({
        from: oppReply.slice(0, 2) as Square,
        to: oppReply.slice(2, 4) as Square,
        promotion: oppReply.length > 4 ? (oppReply[4] as PieceSymbol) : undefined,
      });
      if (m && m.captured && PIECE_VALUE[m.captured] >= 3) {
        const matAfterReply = materialSum(sim, moverColor) - materialSum(sim, oppColor);
        if (matBefore - matAfterReply >= 2) {
          return { isSacrifice: true, sacrificedPiece: m.captured };
        }
      }
    } catch {
      // ignore invalid PV reply
    }
  }

  // Or if mover captured a smaller piece with a larger one leaving net drop >= 2
  if (movedVal - capturedVal >= 2 && oppAttackers.length > 0) {
    return { isSacrifice: true, sacrificedPiece: moved.piece };
  }

  return { isSacrifice: false, sacrificedPiece: null };
}

/**
 * Heuristic check for Chess.com's "Tricky (!?)" classification:
 * A Good or Inaccuracy move that creates a concrete tactical threat
 * (check, fork attacking >= 2 valuable pieces, mate threat, or sacrifice)
 * while excluding simple retreats and simple recaptures.
 */
export function detectTrickyThreat(
  fenBefore: string,
  fenAfter: string,
  moveUci: string,
  prevMoveCapturedSquare: string | null,
  pvLinesBefore: EngineLine[],
  isSacrifice: boolean,
): boolean {
  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;

  // Exclude simple recaptures
  if (prevMoveCapturedSquare && to === prevMoveCapturedSquare) {
    return false;
  }

  const chessBefore = new Chess(fenBefore);
  const piece = chessBefore.get(from);
  if (!piece) return false;
  const moverColor = piece.color;
  const oppColor: "w" | "b" = moverColor === "w" ? "b" : "w";

  // Exclude simple backward retreats for non-knights/non-sacrifices
  const fromRank = Number(from[1]);
  const toRank = Number(to[1]);
  const isRetreat = moverColor === "w" ? toRank < fromRank : toRank > fromRank;
  if (isRetreat && !isSacrifice) return false;

  const chessAfter = new Chess(fenAfter);
  const bestUci = pvLinesBefore[0]?.pvUci[0];

  // If the best move itself already delivers check, don't label a weaker check as "tricky"
  let bestGivesCheck = false;
  if (bestUci) {
    try {
      const bestSim = new Chess(fenBefore);
      bestSim.move({
        from: bestUci.slice(0, 2) as Square,
        to: bestUci.slice(2, 4) as Square,
        promotion: bestUci.length > 4 ? (bestUci[4] as PieceSymbol) : undefined,
      });
      bestGivesCheck = bestSim.isCheck();
    } catch {
      // ignore
    }
  }

  if (isSacrifice) return true;
  if (chessAfter.isCheck() && !bestGivesCheck) return true;

  // Check if moved piece attacks >= 2 valuable enemy pieces (fork/double threat)
  const valuableAttacked = [];
  for (let r = 1; r <= 8; r++) {
    for (const f of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const sq = `${f}${r}` as Square;
      const target = chessAfter.get(sq);
      if (target && target.color === oppColor && (target.type === "k" || PIECE_VALUE[target.type] >= 3)) {
        const attackers = chessAfter.attackers(sq, moverColor);
        if (attackers.includes(to)) {
          valuableAttacked.push(sq);
        }
      }
    }
  }
  return valuableAttacked.length >= 2;
}

export interface ClassifyMoveInput {
  fenBefore: string;
  fenAfter: string;
  moveUci: string;
  color: "w" | "b";
  isBook: boolean;
  evalBefore: PositionEvaluation;
  evalAfter: PositionEvaluation;
  prevClassification: MoveClassification | null;
  prevMoveCapturedSquare: string | null;
  playedMateIn?: number | null;
}

export interface ClassifyMoveResult {
  classification: MoveClassification;
  epLoss: number;
  accuracy: number;
  winPctBeforeMover: number;
  winPctAfterMover: number;
  isSacrifice: boolean;
  sacrificedPiece: PieceSymbol | null;
  missedMate: boolean;
}

export function classifyMove(input: ClassifyMoveInput): ClassifyMoveResult {
  const {
    fenBefore,
    fenAfter,
    moveUci,
    color,
    isBook,
    evalBefore,
    evalAfter,
    prevClassification,
    prevMoveCapturedSquare,
  } = input;

  const winPctBeforeWhite = evalToWinPercent(evalBefore.scoreCp, evalBefore.mate);
  const winPctAfterWhite = evalToWinPercent(evalAfter.scoreCp, evalAfter.mate);

  const winPctBeforeMover = sideWinPercent(winPctBeforeWhite, color);
  const winPctAfterMover = sideWinPercent(winPctAfterWhite, color);

  const epBefore = toExpectedPoints(winPctBeforeMover);
  const epAfter = toExpectedPoints(winPctAfterMover);
  const epLoss = Math.max(0, epBefore - epAfter);

  const accuracy = isBook ? 100 : computeMoveAccuracy(winPctBeforeMover, winPctAfterMover);

  if (isBook) {
    return {
      classification: "book",
      epLoss: 0,
      accuracy: 100,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice: false,
      sacrificedPiece: null,
      missedMate: false,
    };
  }

  const pv1 = evalBefore.lines[0];
  const pv2 = evalBefore.lines[1];
  const isEngineTopMove = evalBefore.bestMoveUci === moveUci || (pv1?.pvUci[0] === moveUci);

  const pv1WinMover = pv1
    ? sideWinPercent(evalToWinPercent(pv1.scoreCp, pv1.mate), color)
    : winPctBeforeMover;
  const pv2WinMover = pv2
    ? sideWinPercent(evalToWinPercent(pv2.scoreCp, pv2.mate), color)
    : pv1WinMover;
  const uniquenessGap = pv2 ? Math.max(0, pv1WinMover - pv2WinMover) : 0;

  // Check if mover had a forced mate and missed it
  const moverMateBefore =
    evalBefore.mate !== null &&
    ((color === "w" && evalBefore.mate > 0) || (color === "b" && evalBefore.mate < 0));
  const moverMateAfter =
    evalAfter.mate !== null &&
    ((color === "w" && evalAfter.mate > 0) || (color === "b" && evalAfter.mate < 0));
  const missedMate = moverMateBefore && !moverMateAfter;

  const { isSacrifice, sacrificedPiece } = detectPieceSacrifice(
    fenBefore,
    moveUci,
    evalAfter.lines[0],
  );

  // 1. BRILLIANT (!!): top or near-top sound piece sacrifice, not already crushing
  if (
    isSacrifice &&
    (isEngineTopMove || epLoss <= 0.03) &&
    winPctBeforeMover < 90 &&
    winPctAfterMover >= 45
  ) {
    return {
      classification: "brilliant",
      epLoss,
      accuracy: Math.max(accuracy, 98),
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice: true,
      sacrificedPiece,
      missedMate: false,
    };
  }

  // 2. GREAT (!): only move saving/winning the position (large gap between PV1 and PV2)
  const flippedOutcome =
    (winPctBeforeMover < 40 && winPctAfterMover >= 48) ||
    (winPctBeforeMover >= 42 && winPctBeforeMover <= 68 && winPctAfterMover >= 72);
  if (
    (isEngineTopMove || epLoss <= 0.02) &&
    (uniquenessGap >= 12 || (uniquenessGap >= 8 && flippedOutcome)) &&
    winPctBeforeMover < 92
  ) {
    return {
      classification: "great",
      epLoss,
      accuracy: Math.max(accuracy, 96),
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate: false,
    };
  }

  // 3. MISS (×): opponent just blundered/mistook and mover failed to punish
  const oppJustErred =
    prevClassification === "blunder" ||
    prevClassification === "mistake" ||
    prevClassification === "miss";
  if ((oppJustErred && epLoss >= 0.12) || (missedMate && epLoss >= 0.10)) {
    return {
      classification: "miss",
      epLoss,
      accuracy,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate,
    };
  }

  // 4. BEST: exact top engine choice (or virtually 0 loss)
  if (isEngineTopMove || epLoss <= 0.002) {
    return {
      classification: "best",
      epLoss: Math.min(epLoss, 0.002),
      accuracy: 100,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate: false,
    };
  }

  // 5. TRICKY (!?): Good or Inaccuracy creating a practical tactical threat
  if (epLoss >= 0.02 && epLoss <= 0.10) {
    const isTricky = detectTrickyThreat(
      fenBefore,
      fenAfter,
      moveUci,
      prevMoveCapturedSquare,
      evalBefore.lines,
      isSacrifice,
    );
    if (isTricky) {
      return {
        classification: "tricky",
        epLoss,
        accuracy,
        winPctBeforeMover,
        winPctAfterMover,
        isSacrifice,
        sacrificedPiece,
        missedMate: false,
      };
    }
  }

  // 6. Standard Expected Points Loss tiers (Chess.com Classification V2)
  let classification: MoveClassification;
  if (epLoss <= 0.02) classification = "excellent";
  else if (epLoss <= 0.05) classification = "good";
  else if (epLoss <= 0.10) classification = "inaccuracy";
  else if (epLoss <= 0.20) classification = "mistake";
  else classification = "blunder";

  return {
    classification,
    epLoss,
    accuracy,
    winPctBeforeMover,
    winPctAfterMover,
    isSacrifice,
    sacrificedPiece,
    missedMate,
  };
}
