/**
 * Rule-based chess coaching engine generating concrete motif notes,
 * 3 distinct Coach Moods (Cheerful Sunny, Sassy Cheeky, Critical Karpov),
 * Key Moments strip data, 1-sentence Game Story summaries, and Top-3 Improvement Reports.
 */
import { Chess, type Square, type PieceSymbol } from "chess.js";
import type {
  AnalyzedMove,
  CoachingNote,
  GameReviewSummary,
  ImprovementTakeaway,
  MoveClassification,
  PhaseRating,
} from "@/lib/analysis/types";
import type { EngineLine } from "@/lib/engine/types";
import type { ParsedGame } from "@/lib/chess/pgn";
import type { CoachMood } from "@/lib/preferences/userPrefs";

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

      const isWeakPawn =
        p.type === "p" &&
        (sq === "b7" || sq === "f7" || sq === "b2" || sq === "f2") &&
        chess.attackers(sq, opp).length <= 1;
      if (p.type === "k" || PIECE_VALUE[p.type] >= 3 || isWeakPawn) {
        targets.push(p.type === "p" ? sq : `${PIECE_NAME[p.type]} on ${sq}`);
      }
    }
  }
  if (targets.length >= 2) return `${targets[0]} and ${targets[1]}`;
  return null;
}

/** Detect pin / skewer along rank/file/diagonal against opponent's king or queen */
function detectPinOrSkewer(fen: string, attackerColor: "w" | "b"): string | null {
  const chess = new Chess(fen);
  const opp: "w" | "b" = attackerColor === "w" ? "b" : "w";
  const oppKing = chess.findPiece({ type: "k", color: opp })[0];
  if (!oppKing) return null;

  const files = "abcdefgh";
  const kf = files.indexOf(oppKing[0]);
  const kr = Number(oppKing[1]) - 1;
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];

  for (const [df, dr] of dirs) {
    let f = kf + df;
    let r = kr + dr;
    let shield: { sq: Square; type: PieceSymbol } | null = null;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const sq = `${files[f]}${r + 1}` as Square;
      const p = chess.get(sq);
      if (p) {
        if (!shield) {
          if (p.color === opp && p.type !== "p") {
            shield = { sq, type: p.type };
          } else {
            break;
          }
        } else {
          if (p.color === attackerColor) {
            const isOrtho = df === 0 || dr === 0;
            const sliderMatches = p.type === "q" || (isOrtho ? p.type === "r" : p.type === "b");
            if (sliderMatches) {
              return `pins the ${PIECE_NAME[shield.type]} on ${shield.sq} to the king`;
            }
          }
          break;
        }
      }
      f += df;
      r += dr;
    }
  }
  return null;
}

/** Detect back-rank vulnerability (trapped king behind unmoved pawns facing enemy rook/queen) */
function detectBackRankWeakness(fen: string, defenderColor: "w" | "b"): boolean {
  const chess = new Chess(fen);
  const kingSq = chess.findPiece({ type: "k", color: defenderColor })[0];
  if (!kingSq) return false;
  const backRank = defenderColor === "w" ? "1" : "8";
  if (kingSq[1] !== backRank) return false;
  const escapeRank = defenderColor === "w" ? "2" : "7";
  const files = "abcdefgh";
  const kf = files.indexOf(kingSq[0]);
  let blockedSquares = 0;
  for (let df = -1; df <= 1; df++) {
    const f = kf + df;
    if (f < 0 || f > 7) {
      blockedSquares += 1;
      continue;
    }
    const p = chess.get(`${files[f]}${escapeRank}` as Square);
    if (p && p.color === defenderColor && p.type === "p") blockedSquares += 1;
  }
  return blockedSquares >= 3;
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
    const pin = !dbl ? detectPinOrSkewer(fenAfter, color) : null;
    return {
      headline: `${moveLabel} · Great`,
      explanation: dbl
        ? `A decisive double attack targeting ${dbl}. No other move keeps nearly the same pressure.`
        : pin
          ? `Great find — ${pin} and keeps total control.`
          : "The only strong continuation here — alternative moves drop significantly in evaluation.",
      motif: dbl ? "Fork / Double Attack" : pin ? "Pin / Skewer" : "Only Good Move",
      severity: "positive",
      bestMoveSan: bestMoveSan ?? san,
      bestMoveUci: bestMoveUci ?? uci,
    };
  }

  if (classification === "best") {
    const dbl = detectDoubleAttack(fenAfter, toSq, color);
    const pin = !dbl ? detectPinOrSkewer(fenAfter, color) : null;
    return {
      headline: `${moveLabel} · Best`,
      explanation: dbl
        ? `Top engine choice — simultaneously pressures ${dbl}.`
        : pin
          ? `Top engine choice — ${pin}.`
          : "Matches Stockfish's top choice for this position.",
      motif: dbl ? "Fork / Double Attack" : pin ? "Pin / Skewer" : "Engine Best",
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
      explanation:
        bestMoveSan && bestMoveSan !== san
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
      motif: dbl ? "Fork / Double Attack" : "Practical Threat",
      severity: "neutral",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  // Inaccuracy, Mistake, Miss, Blunder
  const severity = classification === "blunder" || classification === "miss" ? "critical" : "warning";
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
      motif: "Allows Forced Mate",
      severity: "critical",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (missedMate) {
    return {
      headline: `${moveLabel} · ${label}`,
      explanation: `${sideLabel} missed a forced checkmate starting with ${bestMoveSan ?? "the engine move"}.`,
      motif: "Missed Forced Mate",
      severity: "critical",
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  // Opponent fork or pin reply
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
          motif: "Fork / Double Attack",
          severity,
          bestMoveSan: bestMoveSan ?? undefined,
          bestMoveUci: bestMoveUci ?? undefined,
        };
      }
      const oppPin = detectPinOrSkewer(sim.fen(), opp);
      if (oppPin) {
        return {
          headline: `${moveLabel} · ${label}`,
          explanation: `Allows ${oppMove.san}, which ${oppPin}. ${bestMoveSan ? `${bestMoveSan} prevents the pin.` : ""}`,
          motif: "Pin / Skewer",
          severity,
          bestMoveSan: bestMoveSan ?? undefined,
          bestMoveUci: bestMoveUci ?? undefined,
        };
      }
    } catch {
      // ignore
    }
  }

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

  if (detectBackRankWeakness(fenAfter, color) && (pvAfter[0]?.pvSan.some((s) => s.includes("#") || s.includes("R") || s.includes("Q")))) {
    return {
      headline: `${moveLabel} · ${label}`,
      explanation: `Leaves a back-rank weakness while heavy pieces are active. ${bestMoveSan ? `${bestMoveSan} covers the back rank.` : ""}`,
      motif: "Back-Rank Weakness",
      severity,
      bestMoveSan: bestMoveSan ?? undefined,
      bestMoveUci: bestMoveUci ?? undefined,
    };
  }

  if (phase === "opening" || (ply <= 20 && (san.startsWith("b") || san.startsWith("g") || san.startsWith("f")))) {
    const issue = detectOpeningPrincipleIssue(fenBefore, san, ply, color);
    if (issue) {
      return {
        headline: `${moveLabel} · ${label}`,
        explanation: `${issue} ${bestMoveSan ? `${bestMoveSan} is much safer.` : ""}`,
        motif: "Exposed King",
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
      motif: "Missed Punish",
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
    motif: phase === "endgame" ? "Endgame Pawn/Rook Error" : classification === "blunder" ? "Exposed King" : "Positional Slip",
    severity,
    bestMoveSan: bestMoveSan ?? undefined,
    bestMoveUci: bestMoveUci ?? undefined,
  };
}

export function getMoodCoachingCopy(
  move: AnalyzedMove | null,
  mood: CoachMood,
  opts?: { isStart?: boolean; openingLabel?: string; gameSummaryLabel?: string; result?: string },
): { coachName: string; headline: string; explanation: string } {
  const coachName =
    mood === "cheerful" ? "Coach Sunny" : mood === "sassy" ? "Coach Cheeky" : "Coach Karpov";

  if (!move || opts?.isStart) {
    if (mood === "sassy") {
      return {
        coachName,
        headline: "Ready to judge your moves",
        explanation: opts?.openingLabel
          ? `Starting position (${opts.openingLabel}). Hit Play or step through—I promise I'll only roast the real blunders.`
          : "Step through the game or drag a piece for What-If mode. Let's see how spicy this got.",
      };
    }
    if (mood === "critical") {
      return {
        coachName,
        headline: "Initial Evaluation Ready",
        explanation: opts?.openingLabel
          ? `${opts.openingLabel}. Inspect every turning point and verify concrete variations.`
          : "Step through the game chronologically and scrutinize every critical evaluation swing.",
      };
    }
    return {
      coachName,
      headline: "Starting Position",
      explanation: opts?.openingLabel
        ? `${opts.openingLabel}. Let's explore the key ideas and turning points together!`
        : opts?.gameSummaryLabel || "Step through with arrow keys or hit Play to review every move!",
    };
  }

  const baseHeadline = move.coaching?.headline || `${move.moveNumber}${move.color === "b" ? "..." : "."} ${move.san}`;
  const baseExpl = move.coaching?.explanation || "";
  const cls = move.classification;
  const moveRef = `${move.moveNumber}${move.color === "b" ? "..." : "."} ${move.san}`;

  if (move.coaching?.motif === "Checkmate") {
    if (mood === "sassy") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `Lights out! ${move.san} seals the deal — pack up the pieces and take a bow.`,
      };
    }
    if (mood === "critical") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `Game concluded cleanly with ${move.san}. Review the critical blunders that led to this mating net.`,
      };
    }
    return { coachName, headline: baseHeadline, explanation: baseExpl };
  }

  if (mood === "cheerful") {
    if (cls === "brilliant") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `What a gem! ${baseExpl}`,
      };
    }
    if (cls === "great") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `Great eye spotting ${move.san}! ${baseExpl}`,
      };
    }
    if (cls === "blunder" || cls === "miss" || cls === "mistake") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `Tough moment on ${moveRef}, but great learning chance: ${baseExpl}`,
      };
    }
    return { coachName, headline: baseHeadline, explanation: baseExpl };
  }

  if (mood === "sassy") {
    if (cls === "brilliant") {
      return {
        coachName,
        headline: `${moveRef} · Filthy!!`,
        explanation: `Okay, calm down Morphy! That ${move.san} sacrifice was outrageous. ${baseExpl}`,
      };
    }
    if (cls === "great") {
      return {
        coachName,
        headline: `${moveRef} · Laser precision!`,
        explanation: `Only move on the board and you actually found it. ${baseExpl}`,
      };
    }
    if (cls === "tricky") {
      return {
        coachName,
        headline: `${moveRef} · Spicy trap`,
        explanation: `Not Stockfish's favorite, sure, but definitely chaotic enough to make your opponent sweat. ${move.bestMoveSan ? `(${move.bestMoveSan} was cleaner.)` : ""}`,
      };
    }
    if (cls === "blunder") {
      return {
        coachName,
        headline: `${moveRef} · Ouch!!`,
        explanation:
          move.coaching?.motif === "Hanging Piece"
            ? `Bold strategy—leaving a piece completely undefended to assert dominance? ${baseExpl}`
            : move.coaching?.motif === "Allows Forced Mate"
              ? `Uh oh—you just rolled out the red carpet for checkmate! ${baseExpl}`
              : `Oof, ${move.san} just threw the evaluation off a cliff. ${baseExpl}`,
      };
    }
    if (cls === "miss") {
      return {
        coachName,
        headline: `${moveRef} · Left on the table`,
        explanation: `Your opponent handed you a gift and you politely declined it. ${baseExpl}`,
      };
    }
    if (cls === "mistake" || cls === "inaccuracy") {
      return {
        coachName,
        headline: baseHeadline,
        explanation: `Close, but ${move.bestMoveSan ? `${move.bestMoveSan} had way more bite` : "a bit loose"}. ${baseExpl}`,
      };
    }
    return { coachName, headline: baseHeadline, explanation: baseExpl };
  }

  // mood === "critical" (Coach Karpov)
  if (cls === "brilliant" || cls === "great") {
    return {
      coachName,
      headline: baseHeadline,
      explanation: `Concrete calculation rewarded. ${baseExpl}`,
    };
  }
  if (cls === "blunder" || cls === "miss" || cls === "mistake") {
    return {
      coachName,
      headline: baseHeadline,
      explanation: `Unacceptable imprecision: ${baseExpl} Calculate forcing replies first.`,
    };
  }
  return { coachName, headline: baseHeadline, explanation: baseExpl };
}

export interface KeyMomentItem {
  ply: number;
  label: string;
  classification: MoveClassification;
  isCheckmate: boolean;
}

export function extractKeyMoments(analyzedMoves: Map<number, AnalyzedMove>): KeyMomentItem[] {
  const out: KeyMomentItem[] = [];
  const ordered = Array.from(analyzedMoves.values()).sort((a, b) => a.ply - b.ply);
  for (const m of ordered) {
    const isCheckmate = m.coaching?.motif === "Checkmate";
    const isNotable =
      isCheckmate ||
      m.classification === "brilliant" ||
      m.classification === "great" ||
      m.classification === "blunder" ||
      m.classification === "miss" ||
      m.classification === "mistake";
    if (!isNotable) continue;
    out.push({
      ply: m.ply,
      label: `${m.moveNumber}${m.color === "b" ? "..." : "."}${m.san}`,
      classification: m.classification,
      isCheckmate,
    });
  }
  return out;
}

export function buildGameStory(
  game: ParsedGame,
  analyzedMoves: Map<number, AnalyzedMove>,
  summary: GameReviewSummary | null,
): string | null {
  if (!summary || analyzedMoves.size === 0) return null;
  const ordered = Array.from(analyzedMoves.values()).sort((a, b) => a.ply - b.ply);
  const firstCritical = ordered.find(
    (m) => m.classification === "blunder" || m.classification === "miss" || m.classification === "brilliant",
  );
  const brilliant = ordered.find((m) => m.classification === "brilliant");
  const biggestError = [...ordered]
    .filter((m) => m.classification === "blunder" || m.classification === "miss" || m.classification === "mistake")
    .sort((a, b) => b.epLoss - a.epLoss)[0];

  if (brilliant && biggestError) {
    const moverName = biggestError.color === "w" ? game.white : game.black;
    const errRef = `${biggestError.moveNumber}.${biggestError.color === "b" ? ".." : ""} ${biggestError.san}`;
    const brilRef = `${brilliant.moveNumber}.${brilliant.color === "b" ? ".." : ""} ${brilliant.san}!!`;
    if (biggestError.ply < brilliant.ply) {
      return `Turning point on Move ${biggestError.moveNumber}: ${moverName}'s ${errRef} (${biggestError.coaching?.motif.toLowerCase() ?? "slip"}) opened the door for ${brilRef}.`;
    }
    return `Highlight on Move ${brilliant.moveNumber}: ${brilRef} seized the initiative before ${moverName}'s decisive error on Move ${biggestError.moveNumber} (${biggestError.san}).`;
  }
  if (brilliant) {
    return `Highlight on Move ${brilliant.moveNumber}: ${brilliant.san}!! unleashed a sound sacrifice to seize control.`;
  }
  if (biggestError) {
    const moverName = biggestError.color === "w" ? game.white : game.black;
    return `Decisive swing on Move ${biggestError.moveNumber}: ${moverName}'s ${biggestError.san} (${biggestError.coaching?.motif.toLowerCase() ?? "tactical error"})${biggestError.bestMoveSan ? ` missed ${biggestError.bestMoveSan}` : ""}.`;
  }
  if (firstCritical) {
    return `Key moment on Move ${firstCritical.moveNumber}: ${firstCritical.san} shifted the balance.`;
  }
  return `Clean, disciplined battle — White played at ${summary.whiteAccuracy.toFixed(1)}% accuracy vs Black's ${summary.blackAccuracy.toFixed(1)}%.`;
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
