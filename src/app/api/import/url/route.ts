import { NextResponse } from "next/server";
import type { UrlImportResponse } from "@/lib/import/types";

const LICHESS_UA =
  process.env.LICHESS_USER_AGENT || "ChessleyAnalyzer/1.0 (+http://localhost:3000; local-first)";
const CHESSCOM_UA =
  process.env.CHESSCOM_USER_AGENT ||
  "ChessleyAnalyzer/1.0 (local-first; contact: chessley-local@example.com)";

interface ParsedUrl {
  platform: "lichess" | "chesscom";
  gameId: string;
  flipBoard: boolean;
  canonicalUrl: string;
  gameType?: "live" | "daily";
}

function parseGameUrl(raw: string): ParsedUrl | null {
  let u: URL;
  try {
    const trimmed = raw.trim();
    u = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const segments = u.pathname.split("/").filter(Boolean);

  if (host === "lichess.org") {
    // e.g. lichess.org/{8-char-id} or lichess.org/{12-char-id} or /{id}/black
    const id = segments[0];
    if (!id || !/^[a-zA-Z0-9]{8,12}$/.test(id)) return null;
    const gameId = id.slice(0, 8);
    const flipBoard = segments[1]?.toLowerCase() === "black";
    return {
      platform: "lichess",
      gameId,
      flipBoard,
      canonicalUrl: `https://lichess.org/${gameId}`,
    };
  }

  if (host === "chess.com") {
    // e.g. chess.com/game/live/{id} or /game/daily/{id} or /live/game/{id}
    const idx = segments.findIndex((s) => s === "live" || s === "daily");
    if (idx !== -1 && segments[idx + 1] && /^\d+$/.test(segments[idx + 1])) {
      const gameType = segments[idx] as "live" | "daily";
      const gameId = segments[idx + 1];
      return {
        platform: "chesscom",
        gameId,
        gameType,
        flipBoard: false,
        canonicalUrl: `https://www.chess.com/game/${gameType}/${gameId}`,
      };
    }
    // Also support chess.com/game/{id}
    if (segments[0] === "game" && segments[1] && /^\d+$/.test(segments[1])) {
      return {
        platform: "chesscom",
        gameId: segments[1],
        gameType: "live",
        flipBoard: false,
        canonicalUrl: `https://www.chess.com/game/live/${segments[1]}`,
      };
    }
  }

  return null;
}

export async function POST(req: Request) {
  let body: { url?: string; chessComUsername?: string };
  try {
    body = (await req.json()) as { url?: string; chessComUsername?: string };
  } catch {
    return NextResponse.json<UrlImportResponse>({ ok: false, error: "Invalid request body." }, { status: 400 });
  }

  const parsed = parseGameUrl(body.url || "");
  if (!parsed) {
    return NextResponse.json<UrlImportResponse>(
      {
        ok: false,
        error: "Unrecognized game URL. Paste a Lichess (lichess.org/{id}) or Chess.com (chess.com/game/live/{id}) link.",
      },
      { status: 400 },
    );
  }

  // Lichess single-game official export
  if (parsed.platform === "lichess") {
    try {
      const apiUrl = `https://lichess.org/game/export/${encodeURIComponent(parsed.gameId)}?clocks=true&opening=true&evals=false&tags=true&moves=true`;
      const res = await fetch(apiUrl, {
        headers: {
          Accept: "application/x-chess-pgn",
          "User-Agent": LICHESS_UA,
        },
        signal: AbortSignal.timeout(12_000),
        cache: "no-store",
      });
      if (res.status === 404) {
        return NextResponse.json<UrlImportResponse>(
          { ok: false, platform: "lichess", error: `Lichess game "${parsed.gameId}" was not found.` },
          { status: 404 },
        );
      }
      if (res.status === 429) {
        return NextResponse.json<UrlImportResponse>(
          { ok: false, platform: "lichess", error: "Lichess rate limit reached. Wait 1 minute and retry." },
          { status: 429 },
        );
      }
      if (!res.ok) {
        return NextResponse.json<UrlImportResponse>(
          { ok: false, platform: "lichess", error: `Lichess export returned HTTP ${res.status}.` },
          { status: res.status },
        );
      }
      const pgn = await res.text();
      return NextResponse.json<UrlImportResponse>({
        ok: true,
        platform: "lichess",
        pgn,
        flipBoard: parsed.flipBoard,
        gameId: parsed.gameId,
        url: parsed.canonicalUrl,
      });
    } catch (err) {
      return NextResponse.json<UrlImportResponse>(
        { ok: false, platform: "lichess", error: err instanceof Error ? err.message : "Network error" },
        { status: 502 },
      );
    }
  }

  // Chess.com: STRICT policy compliance — official PubAPI has no single-game endpoint by ID alone.
  // If a username is provided (e.g., last searched username in localStorage), scan recent official archives.
  const username = (body.chessComUsername || "").trim().toLowerCase();
  if (username && /^[a-zA-Z0-9_-]{2,30}$/.test(username)) {
    try {
      const headers = { "User-Agent": CHESSCOM_UA, Accept: "application/json" };
      const archivesRes = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`,
        { headers, signal: AbortSignal.timeout(10_000), cache: "no-store" },
      );
      if (archivesRes.ok) {
        const data = (await archivesRes.json()) as { archives?: string[] };
        const recent = (data.archives || []).slice().reverse().slice(0, 3);
        for (const monthUrl of recent) {
          const mRes = await fetch(monthUrl, {
            headers,
            signal: AbortSignal.timeout(10_000),
            cache: "no-store",
          });
          if (!mRes.ok) continue;
          const mData = (await mRes.json()) as {
            games?: Array<{ url: string; pgn?: string; black?: { username: string } }>;
          };
          const hit = (mData.games || []).find((g) => g.url.includes(parsed.gameId) && g.pgn);
          if (hit && hit.pgn) {
            return NextResponse.json<UrlImportResponse>({
              ok: true,
              platform: "chesscom",
              pgn: hit.pgn,
              flipBoard: hit.black?.username?.toLowerCase() === username,
              gameId: parsed.gameId,
              url: hit.url,
            });
          }
        }
      }
    } catch {
      // fall through to policy-compliant fallback message
    }
  }

  return NextResponse.json<UrlImportResponse>({
    ok: false,
    platform: "chesscom",
    gameId: parsed.gameId,
    url: parsed.canonicalUrl,
    fallbackRequired: true,
    suggestedTab: "username",
    reason: username
      ? `Game #${parsed.gameId} wasn't found in "${username}"'s last 3 monthly Chess.com archives. Chess.com's official PubAPI has no direct single-game lookup (and refreshes up to every 12h). Try the Username tab or paste the PGN directly.`
      : `Chess.com's official Published-Data API does not support direct single-game lookup by URL alone (and prohibits undocumented scraping endpoints). Search either player in the Username tab or paste the game's PGN in the PGN tab.`,
  });
}
