import { parsePgn } from "@/lib/chess/pgn";
import { buildProgressiveReview } from "@/lib/analysis/reviewBuilder";
import type { GamePhase, MoveClassification } from "@/lib/analysis/types";
import type { EngineLine, PositionEvaluation } from "@/lib/engine/types";
import type { SavedGameRecord } from "@/lib/storage/gameLibrary";

export interface BlunderLabItem {
  key: string; // `${gameId}:${ply}`
  gameId: string;
  gameTitle: string;
  opponentLabel: string;
  date: string;
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  uci: string;
  classification: Extract<MoveClassification, "blunder" | "miss" | "mistake">;
  phase: GamePhase;
  motif: string;
  explanation: string;
  fenBefore: string;
  fenAfter: string;
  evalBeforeCp: number | null;
  mateBefore: number | null;
  evalAfterCp: number | null;
  mateAfter: number | null;
  epLoss: number;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  bestPvUci: string[];
  refutationPvUci: string[];
  fixed: boolean;
  fixedAt: string | null;
  attempts: number;
}

export function extractBlunderItemsFromGames(games: SavedGameRecord[]): BlunderLabItem[] {
  const items: BlunderLabItem[] = [];

  for (const rec of games) {
    if (!rec.analysis || !rec.analysis.positions || rec.analysis.positions.length === 0) {
      continue;
    }
    let parsed;
    try {
      parsed = parsePgn(rec.pgn);
    } catch {
      continue;
    }
    const evalMap = new Map<number, PositionEvaluation>();
    for (const pos of rec.analysis.positions) evalMap.set(pos.ply, pos);

    const { analyzedMoves } = buildProgressiveReview(parsed, evalMap);
    const mastery = rec.blunderMastery || {};

    for (const m of Array.from(analyzedMoves.values()).sort((a, b) => a.ply - b.ply)) {
      if (m.classification !== "blunder" && m.classification !== "miss" && m.classification !== "mistake") {
        continue;
      }
      const evBefore = evalMap.get(m.ply - 1);
      const evAfter = evalMap.get(m.ply);
      const bestLine: EngineLine | undefined = m.pvLinesBefore[0];
      const refLine: EngineLine | undefined = m.pvLinesAfter[0];
      const entry = mastery[m.ply];

      items.push({
        key: `${rec.id}:${m.ply}`,
        gameId: rec.id,
        gameTitle: `${rec.headers.white} vs ${rec.headers.black}`,
        opponentLabel: m.color === "w" ? rec.headers.black : rec.headers.white,
        date: rec.headers.date,
        ply: m.ply,
        moveNumber: m.moveNumber,
        color: m.color,
        san: m.san,
        uci: m.uci,
        classification: m.classification,
        phase: m.phase,
        motif: m.coaching?.motif || "Tactical Slip",
        explanation: m.coaching?.explanation || "",
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        evalBeforeCp: evBefore?.scoreCp ?? null,
        mateBefore: evBefore?.mate ?? null,
        evalAfterCp: evAfter?.scoreCp ?? null,
        mateAfter: evAfter?.mate ?? null,
        epLoss: m.epLoss,
        bestMoveUci: m.bestMoveUci,
        bestMoveSan: m.bestMoveSan,
        bestPvUci: bestLine?.pvUci ?? (m.bestMoveUci ? [m.bestMoveUci] : []),
        refutationPvUci: refLine?.pvUci ?? [],
        fixed: Boolean(entry?.fixedAt),
        fixedAt: entry?.fixedAt ?? null,
        attempts: entry?.attempts ?? 0,
      });
    }
  }

  return items;
}

export function countUnmasteredBlunders(games: SavedGameRecord[]): number {
  const items = extractBlunderItemsFromGames(games);
  return items.filter((it) => (it.classification === "blunder" || it.classification === "miss") && !it.fixed).length;
}
