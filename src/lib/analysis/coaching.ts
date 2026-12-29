/**
 * Rule-based chess coaching engine that generates concise, non-redundant
 * human-readable coaching notes for EVERY ply (ensuring a fixed-height Coach Card
 * with zero layout jump) plus the top-3 Game Improvement Report.
 */
import { Chess, type Square, type PieceSymbol } from "chess.js";
import type {
  AnalyzedMove,
  CoachingNote,
  ImprovementTakeaway,
  MoveClassification,
  PhaseRating,
} from "@/lib/analysis/types";
import type { EngineLine } from "@/lib/engine/types";

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

function findHangingPiece(fen: string, color: "w" | "b"): { square: Square; piece: PieceSymbol } | null {
  const chess = new Chess(fen);
  const opp: "w" | "b" = color === "w" ? "b" : "w";
  let worst: { square: Square; piece: PieceSymbol; value: number } | null = null;

  for (let r = 1; r <= 8; r++) {
    for (const f of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const sq = `${f}${r}` as Square;
      const p = chess.get(sq);
      if (!p || p.color !== color || p.type === "k" || p.type === "p") continue;
      const attackers = chess.attackers(sq, opp);
      const defenders = chess.attackers(sq, color);
      if (attackers.length > 0 && defenders.length === 0) {
        const val = PIECE_VALUE[p.type];
        if (!worst || val > worst.value) worst = { square: sq, piece: p.type, value: val };
      }
    }
  }
  return worst ? { square: worst.square, piece: worst.piece } : null;
}

/** Detects double attacks/forks created by `toSquare`, including weak undefended pawns like b7/f7 */
function detectDoubleAttack(fenAfter: string, toSquare: Square, attackerColor: "w" | "b"): string | null {
  const chess = new Chess(fenAfter);
  const opp: "w" | "b" = attackerColor === "w" ? "b" : "w";
  const targets: string[] = [];

  for (let r = 1; r <= 8; r++) {
    for (const f of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const sq = `${f}${r}` as Square;
      const p = chess.get(sq);
      if (!p || p.color !== opp) continue;
      if (!chess.attackers(sq, attackerColor).includes(toSquare)) continue;

      const isWeakPawn = p.type === "p" && (sq === "b7" || sq === "f7" || sq === "b2" || sq === "f2") && chess.attackers(sq, opp).length <= 1;
      if (p.type === "k" || PIECE_VALUE[p.type] >= 3 || isWeakPawn) {
        targets.push(p.type === "p" ? sq : `${PIECE_NAME[p.type]} on ${sq}`);
      }
    }
  }
  if (targets.length >= 2) {
    return `${targets[0]} and ${targets[1]}`;
  }
  return null;
}

function detectOpeningPrincipleIssue(fenBefore: string, moveSan: string, ply: number, color: "w" | "b"): string | null {
  if (ply > 18) return null;
  const fenCastling = fenBefore.split(" ")[2] || "-";
  const canCastle =
    color === "w"
      ? fenCastling.includes("K") || fenCastling.includes("Q")
      : fenCastling.includes("k") || fenCastling.includes("q");
  if (ply >= 10 && canCastle && (moveSan.startsWith("K") || moveSan.startsWith("g") || moveSan.startsWith("b"))) {
    return "This weakens king safety and delays castling while the center is still open.";
  }
  if (moveSan.startsWith("Q") && ply <= 8) {
    return "Bringing the queen out early exposes it to tempo-gaining attacks.";
  }
  return null;
}

export function generateCoachingNote(args: {
  san: string;
  uci: string;
  color: "w" | "b";
  ply: number;
  moveNumber: number;
  phase: "opening" | "middlegame" | "endgame";
  fenBefore: string;
  fenAfter: string;
  classification: MoveClassification;
  epLoss: number;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  pvBefore: EngineLine[];
  pvAfter: EngineLine[];
  missedMate: boolean;
  allowsForcedMate: boolean;
  mateAllowedDistance: number | null;
  isSacrifice: boolean;
  sacrificedPiece: PieceSymbol | null;
  opening?: { eco: string; name: string };
  result?: string;
}): CoachingNote {
  const {
    san,
    uci,
    color,
    ply,
    moveNumber,
    phase,
    fenBefore,
    fenAfter,
    classification,
    epLoss,
    bestMoveSan,
    bestMoveUci,
    pvAfter,
    missedMate,
    allowsForcedMate,
    mateAllowedDistance,
    isSacrifice,
    sacrificedPiece,
    opening,
    result,
  } = args;

  const opp: "w" | "b" = color === "w" ? "b" : "w";
  const toSq = uci.slice(2, 4) as Square;
  const sideLabel = color === "w" ? "White" : "Black";
  const moveLabel = `${moveNumber}${color === "b" ? "..." : "."} ${san}`;

  // Checkmate final ply!
  try {
    const chessAfter = new Chess(fenAfter);
    if (chessAfter.isCheckmate()) {
      return {
        headline: `${result && result !== "*" ? result : color === "w" ? "1-0" : "0-1"} · Checkmate`,
        explanation: `${sideLabel} delivers checkmate with ${san}, ending the game decisively.`,
        motif: "Checkmate",
        severity: "positive",
        bestMoveSan: san,
        bestMoveUci: uci,
      };
    }
    if (chessAfter.isStalemate()) {
      return {
        headline: "½-½ · Stalemate",
        explanation: `${moveLabel} leaves the opponent with no legal moves — the game is drawn.`,
        motif: "Stalemate",
        severity: "neutral",
      };
    }
  } catch {
    // continue normally
  }

  if (classification === "book") {
    return {
      headline: `${moveLabel} · Book`,
      explanation: opening
        ? `${opening.eco} — ${opening.name}. Follows established opening theory.`
        : "Follows standard opening theory.",
      motif: "Opening Theory",
      severity: "neutral",
    };
  }

  if (classification === "brilliant") {
    const pieceWord = sacrificedPiece ? PIECE_NAME[sacrificedPiece] : "piece";
    return {
      headline: `${moveLabel} · Brilliant`,
      explanation: `A sound ${pieceWord} sacrifice that tears open the opponent's king safety and ranks among Stockfish's top choices.`,
      motif: "Piece Sacrifice",
      severity: "positive",
      bestMoveSan: bestMoveSan ?? san,
      bestMoveUci: bestMoveUci ?? uci,
    };
  }

  if (classification === "great") {
    const dbl = detectDoubleAttack(fenAfter, toSq, color);
    return {
      headline: `${moveLabel} · Great`,
      explanation: dbl
        ? `A decisive double attack targeting ${dbl}. No other move keeps nearly the same pressure.`
        : "The only strong continuation here — alternative moves drop significantly in evaluation.",
      motif: dbl ? "Double Attack" : "Only Good Move",
      severity: "positive",
      bestMoveSan: bestMoveSan ?? san,
      bestMoveUci: bestMoveUci ?? uci,
    };
  }

  if (classification === "best") {
    const dbl = detectDoubleAttack(fenAfter, toSq, color);
    return {
      headline: `${moveLabel} · Best`,
      explanation: dbl
        ? `Top engine choice — simultaneously pressures ${dbl}.`
        : "Matches Stockfish's top choice for this position.",
      motif: dbl ? "Double Attack" : "Engine Best",
      severity: "positive",
    };
  }

  if (classification === "excellent") {
    return {
      headline: `${moveLabel} · Excellent`,
      explanation: "Nearly indistinguishable from Stockfish's #1 choice and maintains full control.",
      motif: "Strong Move",
      severity: "neutral",
    };
  }

  if (classification === "good") {
    return {
      headline: `${moveLabel} · Good`,
      explanation: bestMoveSan && bestMoveSan !== san
        ? `A solid move. ${bestMoveSan} is slightly sharper objectively.`
        : "A solid continuation keeping the position balanced.",
      motif: "Solid Play",
      severity: "neutral",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (classification === "tricky") {
    const dbl = detectDoubleAttack(fenAfter, toSq, color);
    return {
      headline: `${moveLabel} · Tricky`,
      explanation: dbl
        ? `Creates a practical double threat on ${dbl}, though ${bestMoveSan ?? "another line"} is objectively cleaner.`
        : isSacrifice
          ? `Poses a tricky tactical sacrifice requiring precise defense, though ${bestMoveSan ?? "the engine line"} is stronger.`
          : `Creates an active practical threat, though ${bestMoveSan ?? "the engine move"} is more accurate.`,
      motif: dbl ? "Double Attack" : "Practical Threat",
      severity: "neutral",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  // Inaccuracy, Mistake, Miss, Blunder
  const severity =
    classification === "blunder" || classification === "miss" ? "critical" : "warning";
  const label =
    classification === "blunder"
      ? "Blunder"
      : classification === "miss"
        ? "Miss"
        : classification === "mistake"
          ? "Mistake"
          : "Inaccuracy";

  if (allowsForcedMate && mateAllowedDistance !== null) {
    return {
      headline: `${moveLabel} · ${label}`,
      explanation: `Allows forced mate in ${mateAllowedDistance}. ${bestMoveSan ? `Play ${bestMoveSan} to keep fighting.` : ""}`,
      motif: `Allows Mate in ${mateAllowedDistance}`,
      severity: "critical",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (missedMate) {
    return {
      headline: `${moveLabel} · ${label}`,
      explanation: `${sideLabel} missed a forced checkmate starting with ${bestMoveSan ?? "the engine move"}.`,
      motif: "Missed Mate",
      severity: "critical",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  // Detect opponent fork reply
  const replyUci = pvAfter[0]?.pvUci[0];
  if (replyUci && replyUci.length >= 4) {
    try {
      const sim = new Chess(fenAfter);
      const oppMove = sim.move({
        from: replyUci.slice(0, 2) as Square,
        to: replyUci.slice(2, 4) as Square,
        promotion: replyUci.length > 4 ? (replyUci[4] as PieceSymbol) : undefined,
      });
      const forkTargets = detectDoubleAttack(sim.fen(), oppMove.to, opp);
      if (forkTargets) {
        return {
          headline: `${moveLabel} · ${label}`,
          explanation: `Lets the opponent strike with ${oppMove.san}, targeting ${forkTargets}. ${bestMoveSan ? `${bestMoveSan} avoids this tactic.` : ""}`,
          motif: "Allows Double Attack",
          severity,
          bestMoveSan: bestMoveSan ?? undefined,
          bestMoveUci: bestMoveUci ?? undefined,
        };
      }
    } catch {
      // ignore
    }
  }

  // Hanging piece
  const hanging = findHangingPiece(fenAfter, color);
  if (hanging) {
    return {
      headline: `${moveLabel} · ${label}`,
      explanation: `Leaves the ${PIECE_NAME[hanging.piece]} on ${hanging.square} undefended. ${bestMoveSan ? `${bestMoveSan} keeps it protected.` : ""}`,
      motif: "Hanging Piece",
      severity,
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  // Opening principle collapse (e.g. 9... b5 exposing the king!)
  if (phase === "opening" || (ply <= 20 && (san.startsWith("b") || san.startsWith("g") || san.startsWith("f")))) {
    const issue = detectOpeningPrincipleIssue(fenBefore, san, ply, color);
    if (issue) {
      return {
        headline: `${moveLabel} · ${label}`,
        explanation: `${issue} ${bestMoveSan ? `${bestMoveSan} is much safer.` : ""}`,
        motif: "King Safety",
        severity,
        bestMoveSan: bestMoveSan ?? undefined,
        bestMoveUci: bestMoveUci ?? undefined,
      };
    }
  }

  const dropPct = Math.round(epLoss * 100);
  if (classification === "miss") {
    return {
      headline: `${moveLabel} · Miss`,
      explanation: `Missed a chance to punish the previous error (~${dropPct}% win-rate drop). ${bestMoveSan ? `${bestMoveSan} was decisive.` : ""}`,
      motif: "Missed Opportunity",
      severity: "critical",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  return {
    headline: `${moveLabel} · ${label}`,
    explanation:
      classification === "blunder"
        ? `Collapses the position (-${dropPct}% win chance). ${bestMoveSan ? `${bestMoveSan} keeps the game alive.` : ""}`
        : classification === "mistake"
          ? `Loses meaningful ground (-${dropPct}% win chance). ${bestMoveSan ? `Consider ${bestMoveSan} instead.` : ""}`
          : `Slightly imprecise (-${dropPct}% win chance). ${bestMoveSan ? `${bestMoveSan} is cleaner.` : ""}`,
    motif: phase === "endgame" ? "Endgame Technique" : classification === "blunder" ? "King Safety / Tactics" : "Positional Slip",
    severity,
    bestMoveSan: bestMoveSan ?? undefined,
    bestMoveUci: bestMoveUci ?? undefined,
  };
}

export function buildImprovementReport(
  color: "w" | "b",
  moves: AnalyzedMove[],
  phases: PhaseRating[],
): ImprovementTakeaway[] {
  const mine = moves.filter((m) => m.color === color);
  const openingPhase = phases.find((p) => p.phase === "opening");
  const middlePhase = phases.find((p) => p.phase === "middlegame");
  const endgamePhase = phases.find((p) => p.phase === "endgame");

  const getAcc = (p?: PhaseRating) =>
    !p || !p.present ? null : color === "w" ? p.whiteAccuracy : p.blackAccuracy;

  const openingErrors = mine.filter(
    (m) => m.phase === "opening" && (m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder"),
  );
  const openingAcc = getAcc(openingPhase);
  let openingTakeaway: ImprovementTakeaway;
  if (openingErrors.length > 0) {
    const worst = openingErrors.sort((a, b) => b.epLoss - a.epLoss)[0];
    openingTakeaway = {
      area: "Opening",
      title: `Tighten ${worst.moveNumber}${color === "b" ? "..." : "."} ${worst.san}`,
      detail: `First major opening slip${worst.bestMoveSan ? ` — ${worst.bestMoveSan} was stronger` : ""}. Review your core setup ideas to exit the opening cleanly.`,
      relatedPly: worst.ply,
      severity: worst.classification === "blunder" ? "urgent" : "focus",
    };
  } else {
    openingTakeaway = {
      area: "Opening",
      title: "Strong opening foundation",
      detail: `Handled the opening cleanly${openingAcc !== null ? ` (${openingAcc.toFixed(1)}% accuracy)` : ""}, following theory into a sound middlegame.`,
      relatedPly: openingPhase?.startPly ?? null,
      severity: "good",
    };
  }

  const tacticalErrors = mine.filter(
    (m) => m.classification === "blunder" || m.classification === "miss" || m.classification === "mistake",
  );
  let tacticsTakeaway: ImprovementTakeaway;
  if (tacticalErrors.length > 0) {
    const worst = tacticalErrors.sort((a, b) => b.epLoss - a.epLoss)[0];
    const motifText = worst.coaching?.motif ?? "tactical oversight";
    tacticsTakeaway = {
      area: "Tactics",
      title: `Watch for ${motifText.toLowerCase()}`,
      detail: `${tacticalErrors.length} critical error${tacticalErrors.length > 1 ? "s" : ""} (largest on ${worst.moveNumber}${color === "b" ? "..." : "."} ${worst.san}). Run a quick checks/captures/threats scan before moving.`,
      relatedPly: worst.ply,
      severity: "urgent",
    };
  } else {
    const bright = mine.filter((m) => m.classification === "brilliant" || m.classification === "great");
    tacticsTakeaway = {
      area: "Tactics",
      title: bright.length > 0 ? "Sharp tactical calculation" : "Clean tactical awareness",
      detail:
        bright.length > 0
          ? `Found ${bright.length} critical tactical move${bright.length > 1 ? "s" : ""} with zero major blunders${getAcc(middlePhase) !== null ? ` (${getAcc(middlePhase)?.toFixed(1)}% middlegame)` : ""}.`
          : `Zero mistakes, misses, or blunders across the game.`,
      relatedPly: bright[0]?.ply ?? null,
      severity: "good",
    };
  }

  const endAcc = getAcc(endgamePhase);
  const endErrors = mine.filter(
    (m) => m.phase === "endgame" && (m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder" || m.classification === "miss"),
  );
  let endgameTakeaway: ImprovementTakeaway;
  if (!endgamePhase?.present) {
    endgameTakeaway = {
      area: "Endgame",
      title: "Decided before the endgame",
      detail: "Concluded in the middlegame. Practicing king-activity and conversion puzzles builds resilience for longer games.",
      relatedPly: null,
      severity: "good",
    };
  } else if (endErrors.length > 0) {
    const worst = endErrors.sort((a, b) => b.epLoss - a.epLoss)[0];
    endgameTakeaway = {
      area: "Endgame",
      title: `Sharpen endgame play (${endAcc?.toFixed(0) ?? "—"}%)`,
      detail: `Key slip on ${worst.moveNumber}${color === "b" ? "..." : "."} ${worst.san}${worst.bestMoveSan ? `; ${worst.bestMoveSan} kept the edge` : ""}. Focus on king centralization and pawn structure.`,
      relatedPly: worst.ply,
      severity: endAcc !== null && endAcc < 70 ? "urgent" : "focus",
    };
  } else {
    endgameTakeaway = {
      area: "Endgame",
      title: `Composed endgame play (${endAcc?.toFixed(0) ?? "—"}%)`,
      detail: "Converted or defended the simplified position cleanly with accurate coordination.",
      relatedPly: endgamePhase.startPly,
      severity: "good",
    };
  }

  return [openingTakeaway, tacticsTakeaway, endgameTakeaway];
}
