/**
 * Chess.com Classification V2 move classifier (all 11 official tiers):
 *   Book, Brilliant (!!), Great (!), Tricky (!?), Best, Excellent, Good,
 *   Inaccuracy (?!), Mistake (?), Miss (×), Blunder (??)
 *
 * Calibrated v2 guardrails:
 *  - Forced-mate blunders NEVER classify as Tricky, Good, or Excellent.
 *  - Tricky (!?) requires winPctBefore >= 25%, no forced mate allowed, and a real threat/sacrifice.
 *  - Blunder sensitivity catches moves collapsing from playable (>= -350cp) to lost (<= -450cp)
 *    even when Expected Points loss is ~0.09–0.19 (e.g., Opera Game 9... b5).
 *  - Severe drops in already-lost positions (e.g., dropping >= 280cp on 14... Qe6) classify as Blunder.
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

/** Helper: score in centipawns from the mover's perspective (null if forced mate) */
function moverScoreCp(ev: PositionEvaluation, color: "w" | "b"): number | null {
  if (ev.scoreCp === null) return null;
  return color === "w" ? ev.scoreCp : -ev.scoreCp;
}

/** Helper: returns positive mate distance if a forced mate exists AGAINST `color` */
function mateAgainstMover(ev: PositionEvaluation, color: "w" | "b"): number | null {
  if (ev.mate === null || ev.mate === 0) return null;
  if (color === "w" && ev.mate < 0) return Math.abs(ev.mate);
  if (color === "b" && ev.mate > 0) return Math.abs(ev.mate);
  return null;
}

function materialBalance(chess: Chess, color: "w" | "b"): number {
  let mine = 0;
  let theirs = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.type === "k") continue;
      if (sq.color === color) mine += PIECE_VALUE[sq.type];
      else theirs += PIECE_VALUE[sq.type];
    }
  }
  return mine - theirs;
}

/**
 * True-sacrifice 2-3 ply verification along the engine's PV line:
 * Ensures temporary trades / immediate recaptures aren't misclassified as Brilliant,
 * while genuine tactical/positional sacrifices (like 10. Nxb5) verify cleanly.
 */
export function detectPieceSacrifice(
  fenBefore: string,
  moveUci: string,
  pvAfter?: EngineLine,
): { isSacrifice: boolean; sacrificedPiece: PieceSymbol | null } {
  const chessBefore = new Chess(fenBefore);
  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;
  const promotion = moveUci.length > 4 ? (moveUci[4] as PieceSymbol) : undefined;

  const movingPiece = chessBefore.get(from);
  if (!movingPiece) return { isSacrifice: false, sacrificedPiece: null };

  const moverColor = movingPiece.color;
  const oppColor: "w" | "b" = moverColor === "w" ? "b" : "w";
  const balanceBefore = materialBalance(chessBefore, moverColor);

  const chess = new Chess(fenBefore);
  let moved;
  try {
    moved = chess.move({ from, to, promotion });
  } catch {
    return { isSacrifice: false, sacrificedPiece: null };
  }
  if (!moved) return { isSacrifice: false, sacrificedPiece: null };

  const capturedVal = moved.captured ? PIECE_VALUE[moved.captured] : 0;
  const movedVal = PIECE_VALUE[moved.piece];

  const oppAttackers = chess.attackers(to, oppColor);
  const ownDefenders = chess.attackers(to, moverColor);

  const candidateEnPrise =
    movedVal >= 3 &&
    oppAttackers.length > 0 &&
    ((ownDefenders.length === 0 && movedVal > capturedVal) ||
      (Math.min(
        ...oppAttackers.map((sq) => {
          const p = chess.get(sq);
          return p ? PIECE_VALUE[p.type] : 99;
        }),
      ) < movedVal &&
        movedVal - capturedVal >= 2));

  if (!candidateEnPrise) {
    return { isSacrifice: false, sacrificedPiece: null };
  }

  // Verify along 2-3 plies of engine PV that mover isn't just immediately winning material back.
  // Only disqualify when the opponent ACCEPTS the sacrifice (`pvAfter[0]` captures on `to`)
  // and the mover recovers equal/better material immediately; if PV declines, the sacrifice stands.
  if (pvAfter && pvAfter.pvUci.length >= 2 && pvAfter.pvUci[0]?.slice(2, 4) === to) {
    const sim = new Chess(chess.fen());
    let pliesSimulated = 0;
    for (let i = 0; i < Math.min(3, pvAfter.pvUci.length); i++) {
      const u = pvAfter.pvUci[i];
      if (!u || u.length < 4) break;
      try {
        sim.move({
          from: u.slice(0, 2) as Square,
          to: u.slice(2, 4) as Square,
          promotion: u.length > 4 ? (u[4] as PieceSymbol) : undefined,
        });
        pliesSimulated += 1;
      } catch {
        break;
      }
    }
    if (pliesSimulated >= 2) {
      const balanceAfterPv = materialBalance(sim, moverColor);
      if (balanceAfterPv >= balanceBefore) {
        return { isSacrifice: false, sacrificedPiece: null };
      }
    }
  }

  return { isSacrifice: true, sacrificedPiece: moved.piece };
}

/**
 * Heuristic check for Chess.com's "Tricky (!?)" classification:
 * Only allowed when winPctBefore >= 25%, no forced mate is allowed, and the move
 * genuinely creates a concrete tactical threat (check, fork on >= 2 valuable targets,
 * or sacrifice) while excluding simple retreats and recaptures.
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

  if (prevMoveCapturedSquare && to === prevMoveCapturedSquare) return false;

  const chessBefore = new Chess(fenBefore);
  const piece = chessBefore.get(from);
  if (!piece) return false;
  const moverColor = piece.color;
  const oppColor: "w" | "b" = moverColor === "w" ? "b" : "w";

  const fromRank = Number(from[1]);
  const toRank = Number(to[1]);
  const isRetreat = moverColor === "w" ? toRank < fromRank : toRank > fromRank;
  if (isRetreat && !isSacrifice) return false;

  const chessAfter = new Chess(fenAfter);
  const bestUci = pvLinesBefore[0]?.pvUci[0];

  let bestGivesCheck = false;
  if (bestUci && bestUci.length >= 4) {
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

  const valuableAttacked = [];
  for (let r = 1; r <= 8; r++) {
    for (const f of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const sq = `${f}${r}` as Square;
      const target = chessAfter.get(sq);
      if (target && target.color === oppColor && (target.type === "k" || PIECE_VALUE[target.type] >= 3)) {
        if (chessAfter.attackers(sq, moverColor).includes(to)) {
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
  allowsForcedMate: boolean;
  mateAllowedDistance: number | null;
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
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  const scoreBeforeMover = moverScoreCp(evalBefore, color);
  const scoreAfterMover = moverScoreCp(evalAfter, color);
  const mateBeforeAgainst = mateAgainstMover(evalBefore, color);
  const mateAfterAgainst = mateAgainstMover(evalAfter, color);
  const allowsForcedMate = mateBeforeAgainst === null && mateAfterAgainst !== null;

  const pv1 = evalBefore.lines[0];
  const pv2 = evalBefore.lines[1];
  const isPrimaryTopMove = evalBefore.bestMoveUci === moveUci || pv1?.pvUci[0] === moveUci;

  // Treat any co-optimal PV move (within 5cp / identical mate) as engine-top choice too
  const matchedPv = evalBefore.lines.find((l) => l.pvUci[0] === moveUci);
  const isCoOptimalTopMove = Boolean(
    matchedPv &&
      pv1 &&
      ((pv1.mate !== null && matchedPv.mate === pv1.mate) ||
        (pv1.mate === null &&
          matchedPv.mate === null &&
          pv1.scoreCp !== null &&
          matchedPv.scoreCp !== null &&
          Math.abs(pv1.scoreCp - matchedPv.scoreCp) <= 5)),
  );
  const isEngineTopMove = isPrimaryTopMove || isCoOptimalTopMove;

  const pv1WinMover = pv1 ? sideWinPercent(evalToWinPercent(pv1.scoreCp, pv1.mate), color) : winPctBeforeMover;
  const pv2WinMover = pv2 ? sideWinPercent(evalToWinPercent(pv2.scoreCp, pv2.mate), color) : pv1WinMover;
  const uniquenessGap = pv2 ? Math.max(0, pv1WinMover - pv2WinMover) : 0;

  const moverMateBefore =
    evalBefore.mate !== null && ((color === "w" && evalBefore.mate > 0) || (color === "b" && evalBefore.mate < 0));
  const moverMateAfter =
    evalAfter.mate !== null && ((color === "w" && evalAfter.mate > 0) || (color === "b" && evalAfter.mate < 0));
  // Never penalize as missedMate when mover played the #1 engine move or kept an overwhelming >= +900cp edge
  const missedMate =
    !isEngineTopMove &&
    moverMateBefore &&
    !moverMateAfter &&
    (scoreAfterMover === null || scoreAfterMover < 900);

  const { isSacrifice, sacrificedPiece } = detectPieceSacrifice(
    fenBefore,
    moveUci,
    evalAfter.lines[0],
  );

  // 0. ENGINE #1 MOVE SAFEGUARD: Playing Stockfish's top choice can NEVER be an error/miss
  // even when shallow search horizon noise causes evalAfter to dip slightly below evalBefore.
  if (isEngineTopMove) {
    const safeAccuracy = computeMoveAccuracy(winPctBeforeMover, Math.max(winPctBeforeMover, winPctAfterMover));
    if (
      isSacrifice &&
      evalBefore.mate === null &&
      winPctBeforeMover < 90 &&
      winPctAfterMover >= 45
    ) {
      return {
        classification: "brilliant",
        epLoss: 0,
        accuracy: Math.max(safeAccuracy, 98),
        winPctBeforeMover,
        winPctAfterMover,
        isSacrifice: true,
        sacrificedPiece,
        missedMate: false,
        allowsForcedMate: false,
        mateAllowedDistance: null,
      };
    }
    const flippedOutcome =
      (winPctBeforeMover < 40 && winPctAfterMover >= 48) ||
      (winPctBeforeMover >= 42 && winPctBeforeMover <= 68 && winPctAfterMover >= 72);
    if (
      (uniquenessGap >= 12 || (uniquenessGap >= 8 && flippedOutcome)) &&
      winPctBeforeMover < 92 &&
      evalBefore.mate === null
    ) {
      return {
        classification: "great",
        epLoss: 0,
        accuracy: Math.max(safeAccuracy, 96),
        winPctBeforeMover,
        winPctAfterMover,
        isSacrifice,
        sacrificedPiece,
        missedMate: false,
        allowsForcedMate: false,
        mateAllowedDistance: null,
      };
    }
    return {
      classification: "best",
      epLoss: 0,
      accuracy: 100,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate: false,
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  // 0b. FORCED-MATE BLUNDER GUARD (NEVER Tricky / Good / Excellent!)
  if (allowsForcedMate && mateAfterAgainst !== null) {
    const isLongLost = scoreBeforeMover !== null && scoreBeforeMover < -600 && mateAfterAgainst > 5;
    const classification: MoveClassification = isLongLost ? "mistake" : "blunder";
    const accuracy = computeMoveAccuracy(winPctBeforeMover, winPctAfterMover, {
      allowsForcedMate: true,
      mateDistance: mateAfterAgainst,
      isSevereBlunder: classification === "blunder",
    });
    return {
      classification,
      epLoss: Math.max(epLoss, 0.25),
      accuracy,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate,
      allowsForcedMate: true,
      mateAllowedDistance: mateAfterAgainst,
    };
  }

  // Also check if already getting mated and sped up mate dramatically? Skip unless not top move.
  const isPlayableToLostBlunder =
    !isEngineTopMove &&
    scoreBeforeMover !== null &&
    scoreAfterMover !== null &&
    scoreBeforeMover >= -350 &&
    scoreAfterMover <= -420 &&
    epLoss >= 0.09;

  // Severe centipawn collapse even in an already-worse position (e.g., Opera Game 14... Qe6 dropping into Bxd7+!)
  const isSevereLossCollapse =
    !isEngineTopMove &&
    scoreBeforeMover !== null &&
    scoreAfterMover !== null &&
    ((scoreBeforeMover < -350 && scoreBeforeMover - scoreAfterMover >= 250) ||
      (scoreBeforeMover < -600 && scoreAfterMover <= -900 && scoreBeforeMover - scoreAfterMover >= 100));

  if (isPlayableToLostBlunder || isSevereLossCollapse || epLoss > 0.20) {
    // Check Miss precedence only when opponent just erred and mover dropped winning advantage
    const oppJustErred =
      prevClassification === "blunder" ||
      prevClassification === "mistake" ||
      prevClassification === "miss";
    const isMiss = (oppJustErred && winPctBeforeMover >= 55 && epLoss >= 0.14) || (missedMate && epLoss >= 0.10);
    const classification: MoveClassification = isMiss ? "miss" : "blunder";
    return {
      classification,
      epLoss,
      accuracy: computeMoveAccuracy(winPctBeforeMover, winPctAfterMover, { isSevereBlunder: true }),
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate,
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  const accuracy = computeMoveAccuracy(winPctBeforeMover, winPctAfterMover);

  // 1. BRILLIANT (!!): top or near-top sound piece sacrifice, NOT already winning/mate
  if (
    isSacrifice &&
    (isEngineTopMove || epLoss <= 0.03) &&
    evalBefore.mate === null &&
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
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  // 2. GREAT (!): only good move / game-changer
  const flippedOutcome =
    (winPctBeforeMover < 40 && winPctAfterMover >= 48) ||
    (winPctBeforeMover >= 42 && winPctBeforeMover <= 68 && winPctAfterMover >= 72);
  if (
    (isEngineTopMove || epLoss <= 0.02) &&
    (uniquenessGap >= 12 || (uniquenessGap >= 8 && flippedOutcome)) &&
    winPctBeforeMover < 92 &&
    evalBefore.mate === null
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
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  // 3. MISS (×): opponent just blundered/mistook and mover failed to punish
  const oppJustErred =
    prevClassification === "blunder" ||
    prevClassification === "mistake" ||
    prevClassification === "miss";
  if ((oppJustErred && winPctBeforeMover >= 50 && epLoss >= 0.12) || (missedMate && epLoss >= 0.08)) {
    return {
      classification: "miss",
      epLoss,
      accuracy,
      winPctBeforeMover,
      winPctAfterMover,
      isSacrifice,
      sacrificedPiece,
      missedMate,
      allowsForcedMate: false,
      mateAllowedDistance: null,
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
      allowsForcedMate: false,
      mateAllowedDistance: null,
    };
  }

  // 5. TRICKY (!?): strictly requires winPctBefore >= 25%, no mate allowed, real threat/sacrifice
  if (winPctBeforeMover >= 25 && epLoss >= 0.02 && epLoss <= 0.10) {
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
        allowsForcedMate: false,
        mateAllowedDistance: null,
      };
    }
  }

  // 6. Standard Expected Points Loss tiers
  let classification: MoveClassification;
  if (epLoss <= 0.02) classification = "excellent";
  else if (epLoss <= 0.05) classification = "good";
  else if (epLoss <= 0.10) classification = "inaccuracy";
  else classification = "mistake";

  return {
    classification,
    epLoss,
    accuracy,
    winPctBeforeMover,
    winPctAfterMover,
    isSacrifice,
    sacrificedPiece,
    missedMate: false,
    allowsForcedMate: false,
    mateAllowedDistance: null,
  };
}
