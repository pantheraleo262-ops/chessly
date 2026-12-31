/**
 * Cross-Game Opening & Habit Analytics computed strictly client-side
 * from saved IndexedDB games (zero network calls).
 */
import type { SavedGameRecord } from "@/lib/storage/gameLibrary";
import { extractBlunderItemsFromGames } from "@/lib/analysis/blunderExtractor";

export interface OpeningHabitStat {
  eco: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  avgAccuracy: number;
}

export interface MotifHabitStat {
  motif: string;
  count: number;
  fixed: number;
}

export interface LibraryInsights {
  totalGames: number;
  analyzedGames: number;
  overallAvgAccuracy: number | null;
  topOpenings: OpeningHabitStat[];
  topMotifs: MotifHabitStat[];
}

export function computeLibraryInsights(games: SavedGameRecord[]): LibraryInsights {
  const analyzed = games.filter((g) => g.analysis !== null);
  let accSum = 0;

  const openingMap = new Map<
    string,
    {
      eco: string;
      name: string;
      games: number;
      wins: number;
      draws: number;
      losses: number;
      accTotal: number;
      accCount: number;
    }
  >();

  for (const g of games) {
    if (g.analysis) {
      accSum += (g.analysis.whiteAccuracy + g.analysis.blackAccuracy) / 2;
    }
    const eco = g.analysis?.opening?.eco || g.headers.eco || "";
    const name = g.analysis?.opening?.name || g.headers.opening || "";
    if (!eco && !name) continue;

    const key = eco || name;
    const cur = openingMap.get(key) ?? {
      eco: eco || "—",
      name: name || eco || "Unknown Opening",
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      accTotal: 0,
      accCount: 0,
    };
    cur.games += 1;
    if (g.headers.result === "1-0") cur.wins += 1;
    else if (g.headers.result === "0-1") cur.losses += 1;
    else if (g.headers.result === "1/2-1/2") cur.draws += 1;

    if (g.analysis) {
      cur.accTotal += (g.analysis.whiteAccuracy + g.analysis.blackAccuracy) / 2;
      cur.accCount += 1;
    }
    openingMap.set(key, cur);
  }

  const topOpenings: OpeningHabitStat[] = Array.from(openingMap.values())
    .sort((a, b) => b.games - a.games || b.accTotal - a.accTotal)
    .slice(0, 4)
    .map((o) => ({
      eco: o.eco,
      name: o.name,
      games: o.games,
      wins: o.wins,
      draws: o.draws,
      losses: o.losses,
      avgAccuracy: o.accCount > 0 ? Math.round((o.accTotal / o.accCount) * 10) / 10 : 0,
    }));

  const blunders = extractBlunderItemsFromGames(analyzed);
  const motifMap = new Map<string, { count: number; fixed: number }>();
  for (const item of blunders) {
    const cur = motifMap.get(item.motif) ?? { count: 0, fixed: 0 };
    cur.count += 1;
    if (item.fixed) cur.fixed += 1;
    motifMap.set(item.motif, cur);
  }
  const topMotifs: MotifHabitStat[] = Array.from(motifMap.entries())
    .map(([motif, stats]) => ({ motif, ...stats }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);

  return {
    totalGames: games.length,
    analyzedGames: analyzed.length,
    overallAvgAccuracy:
      analyzed.length > 0 ? Math.round((accSum / analyzed.length) * 10) / 10 : null,
    topOpenings,
    topMotifs,
  };
}
