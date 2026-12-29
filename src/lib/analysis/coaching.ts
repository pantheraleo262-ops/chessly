/**
 * Rule-based chess coaching engine that generates concise, human-readable
 * explanations for key moments and synthesizes the top 3 actionable takeaways
 * (Opening, Tactics, Endgame) in the Game Improvement Report.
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

function detectForkByMove(fenAfter: string, toSquare: Square, attackerColor: "w" | "b"): string | null {
  const chess = new Chess(fenAfter);
  const opp: "w" | "b" = attackerColor === "w" ? "b" : "w";
  const targets: string[] = [];

  for (let r = 1; r <= 8; r++) {
    for (const f of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const sq = `${f}${r}` as Square;
      const p = chess.get(sq);
      if (!p || p.color !== opp) continue;
      if (p.type === "k" || PIECE_VALUE[p.type] >= 3) {
        if (chess.attackers(sq, attackerColor).includes(toSquare)) {
          targets.push(`${PIECE_NAME[p.type]} on ${sq}`);
        }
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
  const chess = new Chess(fenBefore);
  const fenCastling = fenBefore.split(" ")[2] || "-";
  const canCastle = color === "w" ? fenCastling.includes("K") || fenCastling.includes("Q") : fenCastling.includes("k") || fenCastling.includes("q");
  if (ply >= 10 && canCastle && (moveSan.startsWith("K") || moveSan.startsWith("g") || moveSan.startsWith("f") || moveSan.startsWith("h"))) {
    return "This delays castling and loosens king safety while pieces are still uncoordinated.";
  }
  const kingSq = chess.findPiece({ type: "k", color })[0];
  if (kingSq && (moveSan.startsWith("Q") && ply <= 8)) {
    return "Bringing the queen out early exposes it to tempo-gaining attacks and slows development.";
  }
  return null;
}

export function generateCoachingNote(args: {
  san: string;
  uci: string;
  color: "w" | "b";
  ply: number;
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
  isSacrifice: boolean;
  sacrificedPiece: PieceSymbol | null;
  opening?: { eco: string; name: string };
}): CoachingNote | null {
  const {
    san,
    uci,
    color,
    ply,
    phase,
    fenBefore,
    fenAfter,
    classification,
    epLoss,
    bestMoveSan,
    bestMoveUci,
    pvAfter,
    missedMate,
    isSacrifice,
    sacrificedPiece,
    opening,
  } = args;

  const opp: "w" | "b" = color === "w" ? "b" : "w";
  const toSq = uci.slice(2, 4) as Square;
  const sideLabel = color === "w" ? "White" : "Black";

  if (classification === "book") {
    return {
      headline: opening ? `${opening.eco} — ${opening.name}` : "Book Move",
      explanation: "A recognized opening move that follows established theory.",
      motif: "Opening Theory",
      severity: "neutral",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (classification === "brilliant") {
    const pieceWord = sacrificedPiece ? PIECE_NAME[sacrificedPiece] : "piece";
    return {
      headline: `${san} is Brilliant!`,
      explanation: `A sound ${pieceWord} sacrifice that creates overwhelming tactical or positional compensation and is among Stockfish's top choices.`,
      motif: "Piece Sacrifice",
      severity: "positive",
      bestMoveSan: bestMoveSan ?? san,
      bestMoveUci: bestMoveUci ?? uci,
    };
  }

  if (classification === "great") {
    return {
      headline: `${san} is a Great move`,
      explanation: `The only strong continuation here—other candidate moves drop significantly in evaluation. Great calculation to spot this resource.`,
      motif: "Only Good Move",
      severity: "positive",
      bestMoveSan: bestMoveSan ?? san,
      bestMoveUci: bestMoveUci ?? uci,
    };
  }

  if (classification === "tricky") {
    const forkTarget = detectForkByMove(fenAfter, toSq, color);
    return {
      headline: `${san} poses a practical problem`,
      explanation: forkTarget
        ? `Even though ${bestMoveSan ?? "another move"} is slightly stronger objectively, ${san} attacks the ${forkTarget} and demands accurate defense.`
        : `Creates an active threat that can easily trip up an unprepared opponent, though ${bestMoveSan ?? "the engine line"} is objectively cleaner.`,
      motif: forkTarget ? "Double Attack" : isSacrifice ? "Speculative Sacrifice" : "Practical Threat",
      severity: "neutral",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (classification === "blunder" || classification === "mistake" || classification === "miss" || classification === "inaccuracy") {
    const severity =
      classification === "blunder" || classification === "miss"
        ? "critical"
        : "warning";

    const oppMate =
      pvAfter[0]?.mate !== null &&
      pvAfter[0]?.mate !== undefined &&
      ((opp === "w" && pvAfter[0].mate > 0) || (opp === "b" && pvAfter[0].mate < 0));

    if (missedMate) {
      return {
        headline: classification === "miss" ? `Missed forced checkmate!` : `${san} lets a mate slip`,
        explanation: `${sideLabel} had a forced mating sequence starting with ${bestMoveSan ?? "the engine move"}. Playing ${san} lets the opponent escape.`,
        motif: "Missed Mate",
        severity: "critical",
        bestMoveSan: bestMoveSan ?? undefined,
        bestMoveUci: bestMoveUci ?? undefined,
      };
    }

    if (oppMate && pvAfter[0]?.mate !== null) {
      const m = Math.abs(pvAfter[0].mate);
      return {
        headline: `${san} allows forced mate in ${m}`,
        explanation: `This critically weakens ${sideLabel}'s king safety. ${bestMoveSan ? `Playing ${bestMoveSan} keeps the position alive.` : ""}`,
        motif: "King Safety / Mate Threat",
        severity: "critical",
        bestMoveSan: bestMoveSan ?? undefined,
        bestMoveUci: bestMoveUci ?? undefined,
      };
    }

    // Check if the opponent's best reply delivers a fork
    const replyUci = pvAfter[0]?.pvUci[0];
    if (replyUci && replyUci.length >= 4) {
      try {
        const sim = new Chess(fenAfter);
        const oppMove = sim.move({
          from: replyUci.slice(0, 2) as Square,
          to: replyUci.slice(2, 4) as Square,
          promotion: replyUci.length > 4 ? (replyUci[4] as PieceSymbol) : undefined,
        });
        const forkTargets = detectForkByMove(sim.fen(), oppMove.to, opp);
        if (forkTargets) {
          return {
            headline: `${san} walks into a fork`,
            explanation: `Opponent can respond with ${oppMove.san}, attacking your ${forkTargets}. ${bestMoveSan ? `${bestMoveSan} avoids this tactic.` : ""}`,
            motif: "Allows Fork",
            severity,
            bestMoveSan: bestMoveSan ?? undefined,
            bestMoveUci: bestMoveUci ?? undefined,
          };
        }
      } catch {
        // ignore
      }
    }

    // Check if a valuable piece was left hanging
    const hanging = findHangingPiece(fenAfter, color);
    if (hanging) {
      return {
        headline: `${san} leaves the ${PIECE_NAME[hanging.piece]} on ${hanging.square} hanging`,
        explanation: `Your ${PIECE_NAME[hanging.piece]} on ${hanging.square} is now undefended and attacked. ${bestMoveSan ? `${bestMoveSan} keeps everything protected.` : ""}`,
        motif: "Hanging Piece",
        severity,
        bestMoveSan: bestMoveSan ?? undefined,
        bestMoveUci: bestMoveUci ?? undefined,
      };
    }

    // Opening principles
    if (phase === "opening") {
      const openingIssue = detectOpeningPrincipleIssue(fenBefore, san, ply, color);
      if (openingIssue) {
        return {
          headline: `${san} violates opening principles`,
          explanation: `${openingIssue} ${bestMoveSan ? `${bestMoveSan} develops more smoothly.` : ""}`,
          motif: "Opening Principles",
          severity,
          bestMoveSan: bestMoveSan ?? undefined,
          bestMoveUci: bestMoveUci ?? undefined,
        };
      }
    }

    const dropPct = Math.round(epLoss * 100);
    if (classification === "miss") {
      return {
        headline: `Missed chance to punish`,
        explanation: `Your opponent left an opening, but ${san} drops about ${dropPct}% winning chances. ${bestMoveSan ? `${bestMoveSan} was the winning continuation.` : ""}`,
        motif: "Missed Opportunity",
        severity: "critical",
        bestMoveSan: bestMoveSan ?? undefined,
        bestMoveUci: bestMoveUci ?? undefined,
      };
    }

    const verb =
      classification === "blunder"
        ? "gives away a decisive advantage"
        : classification === "mistake"
          ? "loses ground"
          : "is slightly imprecise";
    return {
      headline: `${san} ${verb}`,
      explanation: `Win probability drops by ~${dropPct}%. ${bestMoveSan ? `Consider ${bestMoveSan} to maintain control.` : ""}`,
      motif: phase === "endgame" ? "Endgame Technique" : phase === "opening" ? "Opening Accuracy" : "Positional Slip",
      severity,
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  return null;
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

  // 1. Opening takeaway
  const openingErrors = mine.filter(
    (m) => m.phase === "opening" && (m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder"),
  );
  const openingAcc = getAcc(openingPhase);
  let openingTakeaway: ImprovementTakeaway;
  if (openingErrors.length > 0) {
    const worst = openingErrors.sort((a, b) => b.epLoss - a.epLoss)[0];
    openingTakeaway = {
      area: "Opening",
      title: `Tighten move ${worst.moveNumber} (${worst.san})`,
      detail: `Your first major opening slip came on ${worst.moveNumber}.${color === "b" ? ".." : ""} ${worst.san}${worst.bestMoveSan ? ` — try ${worst.bestMoveSan} instead` : ""}. Review your core setup ideas to keep accuracy above 85% exiting the opening.`,
      relatedPly: worst.ply,
      severity: worst.classification === "blunder" ? "urgent" : "focus",
    };
  } else {
    openingTakeaway = {
      area: "Opening",
      title: "Strong opening foundation",
      detail: `You handled the opening cleanly${openingAcc !== null ? ` (${openingAcc.toFixed(1)}% accuracy)` : ""}, following theory and reaching the middlegame with a sound structure.`,
      relatedPly: openingPhase?.startPly ?? null,
      severity: "good",
    };
  }

  // 2. Tactics takeaway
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
      detail: `${tacticalErrors.length} critical error${tacticalErrors.length > 1 ? "s" : ""} swung the game (largest on move ${worst.moveNumber}, ${worst.san}). Before committing, run a quick blunder check for checks, captures, and undefended pieces.`,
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
          ? `You found ${bright.length} critical tactical move${bright.length > 1 ? "s" : ""} with zero major blunders${getAcc(middlePhase) !== null ? ` (${getAcc(middlePhase)?.toFixed(1)}% middlegame accuracy)` : ""}.`
          : `Zero mistakes, misses, or blunders across the game — excellent calculation discipline.`,
      relatedPly: bright[0]?.ply ?? null,
      severity: "good",
    };
  }

  // 3. Endgame takeaway
  const endAcc = getAcc(endgamePhase);
  const endErrors = mine.filter(
    (m) => m.phase === "endgame" && (m.classification === "inaccuracy" || m.classification === "mistake" || m.classification === "blunder" || m.classification === "miss"),
  );
  let endgameTakeaway: ImprovementTakeaway;
  if (!endgamePhase?.present) {
    endgameTakeaway = {
      area: "Endgame",
      title: "Decided before the endgame",
      detail: "This game concluded in the middlegame. Practicing king-activity and conversion puzzles ensures you stay sharp when games simplify.",
      relatedPly: null,
      severity: "good",
    };
  } else if (endErrors.length > 0) {
    const worst = endErrors.sort((a, b) => b.epLoss - a.epLoss)[0];
    endgameTakeaway = {
      area: "Endgame",
      title: `Sharpen endgame conversion (${endAcc?.toFixed(0) ?? "—"}%)`,
      detail: `Key slip on move ${worst.moveNumber} (${worst.san})${worst.bestMoveSan ? `; ${worst.bestMoveSan} kept the edge` : ""}. Focus on king centralization, passed pawns, and rook activity.`,
      relatedPly: worst.ply,
      severity: endAcc !== null && endAcc < 65 ? "urgent" : "focus",
    };
  } else {
    endgameTakeaway = {
      area: "Endgame",
      title: `Composed endgame play (${endAcc?.toFixed(0) ?? "—"}%)`,
      detail: "You converted or defended the simplified position cleanly with accurate piece coordination.",
      relatedPly: endgamePhase.startPly,
      severity: "good",
    };
  }

  return [openingTakeaway, tacticsTakeaway, endgameTakeaway];
}
