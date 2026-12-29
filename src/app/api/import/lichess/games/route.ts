import { NextResponse } from "next/server";
import type { GameSummary } from "@/lib/import/types";

const USER_AGENT = process.env.LICHESS_USER_AGENT || "ChessleyAnalyzer/1.0 (+http://localhost:3000; local-first)";

interface LichessGameJson {
  id: string;
  speed?: string;
  perf?: string;
  clock?: { initial: number; increment: number };
  createdAt?: number;
  lastMoveAt?: number;
  winner?: "white" | "black";
  status?: string;
  opening?: { eco?: string; name?: string };
  pgn?: string;
  players?: {
    white?: { user?: { name?: string }; rating?: number; aiLevel?: number };
    black?: { user?: { name?: string }; rating?: number; aiLevel?: number };
  };
}

function mapResult(winner: "white" | "black" | undefined, side: "white" | "black"): "win" | "loss" | "draw" {
  if (!winner) return "draw";
  return winner === side ? "win" : "loss";
}

function formatTimeControl(clock?: { initial: number; increment: number }): string {
  if (!clock) return "Correspondence";
  const mins = Math.round(clock.initial / 60);
  if (mins >= 1) return `${mins}+${clock.increment}`;
  return `${clock.initial}s+${clock.increment}`;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const username = (searchParams.get("username") || "").trim();
  const max = Math.min(25, Math.max(1, parseInt(searchParams.get("max") || "20", 10) || 20));

  if (!username || !/^[a-zA-Z0-9_-]{2,30}$/.test(username)) {
    return NextResponse.json({ error: "Please enter a valid Lichess username." }, { status: 400 });
  }

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${max}&opening=true&clocks=true&pgnInJson=true&evals=false&perfType=ultraBullet,bullet,blitz,rapid,classical,correspondence`;

  try {
    const res = await fetch(url, {
      headers: {
        Accept: "application/x-ndjson",
        "User-Agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });

    if (res.status === 404) {
      return NextResponse.json({ error: `Lichess user "${username}" not found.` }, { status: 404 });
    }
    if (res.status === 429) {
      return NextResponse.json(
        { error: "Lichess rate limit reached. Please wait 1 minute and try again." },
        { status: 429 },
      );
    }
    if (!res.ok) {
      return NextResponse.json(
        { error: `Lichess API returned HTTP ${res.status}.` },
        { status: res.status },
      );
    }

    const text = await res.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const lowerUser = username.toLowerCase();

    const games: GameSummary[] = [];
    for (const line of lines) {
      try {
        const g = JSON.parse(line) as LichessGameJson;
        if (!g.pgn) continue;
        const wName = g.players?.white?.user?.name || (g.players?.white?.aiLevel ? `Stockfish Lv.${g.players.white.aiLevel}` : "Anonymous");
        const bName = g.players?.black?.user?.name || (g.players?.black?.aiLevel ? `Stockfish Lv.${g.players.black.aiLevel}` : "Anonymous");
        const wRes = mapResult(g.winner, "white");
        const bRes = mapResult(g.winner, "black");
        const isBlack = bName.toLowerCase() === lowerUser;
        const userPerspective: "w" | "b" = isBlack ? "b" : "w";
        const rawSpeed = g.speed || g.perf || "rapid";
        const timeClass = rawSpeed.charAt(0).toUpperCase() + rawSpeed.slice(1);
        const ts = g.lastMoveAt || g.createdAt || Date.now();

        games.push({
          id: g.id,
          platform: "lichess",
          url: `https://lichess.org/${g.id}`,
          white: { name: wName, rating: g.players?.white?.rating ?? null, result: wRes },
          black: { name: bName, rating: g.players?.black?.rating ?? null, result: bRes },
          userPerspective,
          userResult: userPerspective === "w" ? wRes : bRes,
          timeClass,
          timeControl: formatTimeControl(g.clock),
          date: new Date(ts).toISOString(),
          opening: g.opening?.name ? `${g.opening.eco ? g.opening.eco + " — " : ""}${g.opening.name}` : undefined,
          pgn: g.pgn,
        });
      } catch {
        // skip malformed line
      }
    }

    return NextResponse.json({ games, username, platform: "lichess" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach Lichess API";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
