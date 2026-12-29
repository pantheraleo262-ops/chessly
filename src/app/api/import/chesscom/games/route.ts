import { NextResponse } from "next/server";
import type { GameSummary } from "@/lib/import/types";

const USER_AGENT =
  process.env.CHESSCOM_USER_AGENT ||
  "ChessleyAnalyzer/1.0 (local-first; contact: chessley-local@example.com)";

interface ChessComPlayer {
  username: string;
  rating?: number;
  result: string;
}

interface ChessComGame {
  url: string;
  pgn?: string;
  time_control?: string;
  end_time?: number;
  time_class?: string;
  rules?: string;
  white: ChessComPlayer;
  black: ChessComPlayer;
  eco?: string;
}

function mapChessComResult(result: string): "win" | "loss" | "draw" {
  if (result === "win") return "win";
  if (
    result === "agreed" ||
    result === "repetition" ||
    result === "stalemate" ||
    result === "insufficient" ||
    result === "50move" ||
    result === "timevsinsufficient"
  ) {
    return "draw";
  }
  return "loss";
}

function extractOpeningFromEcoUrl(ecoUrl?: string): string | undefined {
  if (!ecoUrl) return undefined;
  const slug = ecoUrl.split("/").pop();
  if (!slug) return undefined;
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 60);
}

function formatChessComTimeControl(tc?: string): string {
  if (!tc) return "—";
  if (tc.includes("/")) return "Daily";
  const parts = tc.split("+");
  const base = parseInt(parts[0], 10);
  const inc = parts[1] ? parseInt(parts[1], 10) : 0;
  if (Number.isNaN(base)) return tc;
  if (base >= 60) return `${Math.round(base / 60)}+${inc}`;
  return `${base}s+${inc}`;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const username = (searchParams.get("username") || "").trim().toLowerCase();
  const max = Math.min(25, Math.max(1, parseInt(searchParams.get("max") || "20", 10) || 20));

  if (!username || !/^[a-zA-Z0-9_-]{2,30}$/.test(username)) {
    return NextResponse.json({ error: "Please enter a valid Chess.com username." }, { status: 400 });
  }

  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };

  try {
    // 1. Serial fetch: monthly archive URLs
    const archivesRes = await fetch(
      `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`,
      { headers, signal: AbortSignal.timeout(12_000), cache: "no-store" },
    );

    if (archivesRes.status === 404) {
      return NextResponse.json({ error: `Chess.com user "${username}" not found.` }, { status: 404 });
    }
    if (archivesRes.status === 403) {
      return NextResponse.json(
        { error: "Chess.com rejected the request (403). Check CHESSCOM_USER_AGENT contact info." },
        { status: 403 },
      );
    }
    if (archivesRes.status === 429) {
      return NextResponse.json(
        { error: "Chess.com rate limit reached. Please try again shortly." },
        { status: 429 },
      );
    }
    if (!archivesRes.ok) {
      return NextResponse.json(
        { error: `Chess.com API returned HTTP ${archivesRes.status}.` },
        { status: archivesRes.status },
      );
    }

    const archivesData = (await archivesRes.json()) as { archives?: string[] };
    const archiveUrls = (archivesData.archives || []).slice().reverse();

    // 2. Walk backwards strictly serially (Chess.com forbids parallel requests)
    const collected: ChessComGame[] = [];
    for (let i = 0; i < Math.min(archiveUrls.length, 4) && collected.length < max; i++) {
      const monthRes = await fetch(archiveUrls[i], {
        headers,
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      if (!monthRes.ok) break;
      const monthData = (await monthRes.json()) as { games?: ChessComGame[] };
      const standardGames = (monthData.games || [])
        .filter((g) => g.pgn && (!g.rules || g.rules === "chess"))
        .sort((a, b) => (b.end_time || 0) - (a.end_time || 0));
      for (const g of standardGames) {
        collected.push(g);
        if (collected.length >= max) break;
      }
    }

    const games: GameSummary[] = collected.map((g) => {
      const wRes = mapChessComResult(g.white.result);
      const bRes = mapChessComResult(g.black.result);
      const isBlack = g.black.username.toLowerCase() === username;
      const userPerspective: "w" | "b" = isBlack ? "b" : "w";
      const tc = g.time_class || "rapid";
      const timeClass = tc.charAt(0).toUpperCase() + tc.slice(1);
      const id = g.url.split("/").pop() || String(g.end_time || Math.random());

      return {
        id,
        platform: "chesscom",
        url: g.url,
        white: { name: g.white.username, rating: g.white.rating ?? null, result: wRes },
        black: { name: g.black.username, rating: g.black.rating ?? null, result: bRes },
        userPerspective,
        userResult: userPerspective === "w" ? wRes : bRes,
        timeClass,
        timeControl: formatChessComTimeControl(g.time_control),
        date: new Date((g.end_time || Date.now() / 1000) * 1000).toISOString(),
        opening: extractOpeningFromEcoUrl(g.eco),
        pgn: g.pgn || "",
      };
    });

    return NextResponse.json({ games, username, platform: "chesscom" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to reach Chess.com API";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
