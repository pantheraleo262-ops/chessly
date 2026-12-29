/**
 * Turns a parsed game + a (possibly partial!) map of PositionEvaluations
 * into progressively updated AnalyzedMove[] and GameReviewSummary so the UI
 * can display evals, graph points, badges, and accuracy as SSE results stream in.
 */
import type { PositionEvaluation } from "@/lib/engine/types";
import type {
  AnalyzedMove,
  GameReviewSummary,
  MoveClassification,
} from "@/lib/analysis/types";
import { CLASSIFICATION_ORDER } from "@/lib/analysis/types";
import type { ParsedGame } from "@/lib/chess/pgn";
import { detectGameOpening, lookupOpening } from "@/lib/analysis/openings";
import { buildPhaseRatings, detectPhases, estimateGameRating } from "@/lib/analysis/phases";
import { classifyMove } from "@/lib/analysis/classify";
import { buildImprovementReport, generateCoachingNote } from "@/lib/analysis/coaching";
import { computeGameAccuracy } from "@/lib/analysis/accuracy";
import { evalToWinPercent } from "@/lib/analysis/winProbability";
import { uciToSan } from "@/lib/chess/pgn";

function emptyCounts(): Record<MoveClassification, number> {
  return CLASSIFICATION_ORDER.reduce(
    (acc, key) => {
      acc[key] = 0;
      return acc;
    },
    {} as Record<MoveClassification, number>,
  );
}

export function buildProgressiveReview(
  game: ParsedGame,
  evalMap: Map<number, PositionEvaluation>,
): {
  analyzedMoves: Map<number, AnalyzedMove>;
  summary: GameReviewSummary | null;
  opening: { eco: string; name: string } | null;
  lastBookPly: number;
} {
  const { opening, lastBookPly } = detectGameOpening(game.fens);
  const phases = detectPhases(game.fens, lastBookPly);
  const analyzedMoves = new Map<number, AnalyzedMove>();

  let prevClassification: MoveClassification | null = null;
  let prevCapturedSquare: string | null = null;

  for (let ply = 1; ply <= game.moves.length; ply++) {
    const move = game.moves[ply - 1];
    const evalBefore = evalMap.get(ply - 1);
    const evalAfter = evalMap.get(ply);

    if (!evalBefore || !evalAfter) {
      prevClassification = null;
      prevCapturedSquare = move.captured ? move.to : null;
      continue;
    }

    const isBook = ply <= lastBookPly;
    const moveOpening = isBook ? lookupOpening(move.fenAfter) ?? opening ?? undefined : undefined;

    const result = classifyMove({
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      moveUci: move.uci,
      color: move.color,
      isBook,
      evalBefore,
      evalAfter,
      prevClassification,
      prevMoveCapturedSquare: prevCapturedSquare,
    });

    const bestMoveUci = evalBefore.bestMoveUci ?? evalBefore.lines[0]?.pvUci[0] ?? null;
    const bestMoveSan = bestMoveUci ? uciToSan(move.fenBefore, bestMoveUci) : null;

    const isKeyMoment =
      result.classification === "brilliant" ||
      result.classification === "great" ||
      result.classification === "miss" ||
      result.classification === "blunder" ||
      result.classification === "mistake" ||
      (result.classification === "tricky" && result.epLoss >= 0.04) ||
      (ply === lastBookPly && lastBookPly > 0);

    const coaching = generateCoachingNote({
      san: move.san,
      uci: move.uci,
      color: move.color,
      ply,
      moveNumber: move.moveNumber,
      phase: phases[ply] ?? "middlegame",
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      classification: result.classification,
      epLoss: result.epLoss,
      bestMoveSan,
      bestMoveUci,
      pvBefore: evalBefore.lines,
      pvAfter: evalAfter.lines,
      missedMate: result.missedMate,
      allowsForcedMate: result.allowsForcedMate,
      mateAllowedDistance: result.mateAllowedDistance,
      isSacrifice: result.isSacrifice,
      sacrificedPiece: result.sacrificedPiece,
      opening: moveOpening,
      result: game.result,
    });

    analyzedMoves.set(ply, {
      ply,
      moveNumber: move.moveNumber,
      color: move.color,
      san: move.san,
      uci: move.uci,
      from: move.from,
      to: move.to,
      fenBefore: move.fenBefore,
      fenAfter: move.fenAfter,
      scoreCpAfter: evalAfter.scoreCp,
      mateAfter: evalAfter.mate,
      winPctWhiteAfter: evalToWinPercent(evalAfter.scoreCp, evalAfter.mate),
      winPctBeforeMover: result.winPctBeforeMover,
      winPctAfterMover: result.winPctAfterMover,
      epLoss: result.epLoss,
      accuracy: Math.round(result.accuracy * 10) / 10,
      classification: result.classification,
      phase: phases[ply] ?? "middlegame",
      opening: moveOpening,
      bestMoveUci,
      bestMoveSan,
      pvLinesBefore: evalBefore.lines,
      pvLinesAfter: evalAfter.lines,
      coaching,
      isKeyMoment,
    });

    prevClassification = result.classification;
    prevCapturedSquare = move.captured ? move.to : null;
  }

  // Build summary once at least 1 move is analyzed
  if (analyzedMoves.size === 0) {
    return { analyzedMoves, summary: null, opening, lastBookPly };
  }

  const orderedMoves = Array.from(analyzedMoves.values()).sort((a, b) => a.ply - b.ply);
  const winSeriesWhite: number[] = [];
  for (let ply = 0; ply <= game.moves.length; ply++) {
    const ev = evalMap.get(ply);
    winSeriesWhite.push(ev ? evalToWinPercent(ev.scoreCp, ev.mate) : 50);
  }

  const whiteMoves = orderedMoves.filter((m) => m.color === "w");
  const blackMoves = orderedMoves.filter((m) => m.color === "b");

  const whiteAccuracy = computeGameAccuracy(winSeriesWhite, whiteMoves);
  const blackAccuracy = computeGameAccuracy(winSeriesWhite, blackMoves);

  const counts = {
    w: emptyCounts(),
    b: emptyCounts(),
  };
  for (const m of orderedMoves) {
    counts[m.color][m.classification] += 1;
  }

  const phaseRatings = buildPhaseRatings(orderedMoves, winSeriesWhite);

  const resultStr = game.headers.Result || "*";
  const wRes = resultStr === "1-0" ? "win" : resultStr === "0-1" ? "loss" : resultStr === "1/2-1/2" ? "draw" : undefined;
  const bRes = resultStr === "0-1" ? "win" : resultStr === "1-0" ? "loss" : resultStr === "1/2-1/2" ? "draw" : undefined;

  const wElo = parseInt(game.headers.WhiteElo || "", 10) || null;
  const bElo = parseInt(game.headers.BlackElo || "", 10) || null;

  const summary: GameReviewSummary = {
    whiteAccuracy,
    blackAccuracy,
    whiteGameRating: estimateGameRating(whiteAccuracy, wElo, bElo, wRes),
    blackGameRating: estimateGameRating(blackAccuracy, bElo, wElo, bRes),
    counts,
    phases: phaseRatings,
    opening,
    takeaways: {
      w: buildImprovementReport("w", orderedMoves, phaseRatings),
      b: buildImprovementReport("b", orderedMoves, phaseRatings),
    },
  };

  return { analyzedMoves, summary, opening, lastBookPly };
}
