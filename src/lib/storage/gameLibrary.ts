/**
 * Unified offline IndexedDB storage layer (`chessley-db`, object store `games`).
 * Replaces the separate analysis cache so saved games, metadata, tags, notes,
 * and full ply evaluations live together with zero duplication.
 */
import type { PositionEvaluation } from "@/lib/engine/types";
import type {
  GameReviewSummary,
  ImprovementTakeaway,
  MoveClassification,
  PhaseRating,
} from "@/lib/analysis/types";
import type { ParsedGame } from "@/lib/chess/pgn";

export type GameSource = "chesscom" | "lichess" | "pgn";

export interface SavedGameHeaders {
  white: string;
  black: string;
  whiteElo: string;
  blackElo: string;
  result: string;
  date: string;
  event: string;
  timeControl: string;
  eco: string;
  opening: string;
  source: GameSource;
}

export const ANALYSIS_VERSION = 4;
export const ACTIVE_GAME_STORAGE_KEY = "chessley_active_game_id";

export interface BlunderMasteryEntry {
  fixedAt: string | null;
  attempts: number;
}

export interface SavedGameAnalysis {
  analysisVersion?: number;
  depth: number;
  engineVersion: string;
  positions: PositionEvaluation[];
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteGameRating: number;
  blackGameRating: number;
  phases: PhaseRating[];
  opening: { eco: string; name: string } | null;
  takeaways: {
    w: ImprovementTakeaway[];
    b: ImprovementTakeaway[];
  };
}

export interface SavedGameCounts {
  brilliant: number;
  great: number;
  tricky: number;
  best: number;
  excellent: number;
  good: number;
  book: number;
  inaccuracy: number;
  mistake: number;
  miss: number;
  blunder: number;
}

export interface SavedGameRecord {
  id: string;
  pgn: string;
  headers: SavedGameHeaders;
  analysis: SavedGameAnalysis | null;
  counts: SavedGameCounts;
  starred: boolean;
  notes: string;
  tags: string[];
  blunderMastery?: Record<number, BlunderMasteryEntry>;
  savedAt: string;
  lastOpenedAt: string;
}

const DB_NAME = "chessley-db";
const STORE_NAME = "games";
const DB_VERSION = 1;
const LS_FALLBACK_KEY = "chessley_library_fallback";

export function emptySavedCounts(): SavedGameCounts {
  return {
    brilliant: 0,
    great: 0,
    tricky: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function normalizePgnId(pgn: string): string {
  const normalized = pgn.replace(/\r\n/g, "\n").replace(/\s+/g, " ").trim();
  // Deterministic 64-bit dual FNV-1a fingerprint (works synchronously & offline)
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < normalized.length; i++) {
    const c = normalized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `game_${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${normalized.length}`;
}

export function inferGameSource(pgn: string, explicitSource?: GameSource): GameSource {
  if (explicitSource) return explicitSource;
  if (/chess\.com/i.test(pgn)) return "chesscom";
  if (/lichess\.org/i.test(pgn)) return "lichess";
  return "pgn";
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLsFallback(): SavedGameRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    return raw ? (JSON.parse(raw) as SavedGameRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLsFallback(items: SavedGameRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // ignore quota exceeded
  }
}

export async function listSavedGames(): Promise<SavedGameRecord[]> {
  const db = await openDb();
  if (db) {
    try {
      const all = await new Promise<SavedGameRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result as SavedGameRecord[]) || []);
        req.onerror = () => reject(req.error);
      });
      return all.sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
    } catch {
      // fall through
    }
  }
  return readLsFallback().sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
}

export async function getSavedGame(id: string): Promise<SavedGameRecord | null> {
  const db = await openDb();
  if (db) {
    try {
      const rec = await new Promise<SavedGameRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result as SavedGameRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      return rec ?? null;
    } catch {
      // fall through
    }
  }
  return readLsFallback().find((r) => r.id === id) ?? null;
}

export async function saveGameRecord(record: SavedGameRecord): Promise<SavedGameRecord> {
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return record;
    } catch {
      // fall through
    }
  }
  const existing = readLsFallback().filter((r) => r.id !== record.id);
  existing.unshift(record);
  writeLsFallback(existing);
  return record;
}

export async function deleteSavedGame(id: string): Promise<void> {
  const db = await openDb();
  if (db) {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      return;
    } catch {
      // fall through
    }
  }
  writeLsFallback(readLsFallback().filter((r) => r.id !== id));
}

function sumCounts(summary: GameReviewSummary): SavedGameCounts {
  const out = emptySavedCounts();
  (Object.keys(out) as MoveClassification[]).forEach((k) => {
    out[k] = (summary.counts.w[k] || 0) + (summary.counts.b[k] || 0);
  });
  return out;
}

/**
 * Smart upsert: saves an analyzed game to `chessley-db`, preserving existing
 * `starred`, `notes`, and `tags` when updating in place (e.g., deeper re-analysis).
 */
export async function upsertAnalyzedGame(args: {
  game: ParsedGame;
  source?: GameSource;
  positions: PositionEvaluation[];
  summary: GameReviewSummary;
  depth: number;
  engineVersion: string;
}): Promise<SavedGameRecord> {
  const id = normalizePgnId(args.game.pgn);
  const existing = await getSavedGame(id);
  const now = new Date().toISOString();

  // Only skip overwriting if existing record already has v2 analysis at a strictly deeper depth
  const shouldKeepExistingAnalysis =
    existing?.analysis &&
    existing.analysis.analysisVersion === ANALYSIS_VERSION &&
    existing.analysis.depth > args.depth;

  const record: SavedGameRecord = {
    id,
    pgn: args.game.pgn,
    headers: {
      white: args.game.white,
      black: args.game.black,
      whiteElo: args.game.whiteElo,
      blackElo: args.game.blackElo,
      result: args.game.result,
      date: args.game.date,
      event: args.game.event,
      timeControl: args.game.timeControl,
      eco: args.summary.opening?.eco || args.game.eco,
      opening: args.summary.opening?.name || args.game.opening,
      source: existing?.headers.source || inferGameSource(args.game.pgn, args.source),
    },
    analysis: shouldKeepExistingAnalysis
      ? existing.analysis
      : {
          analysisVersion: ANALYSIS_VERSION,
          depth: args.depth,
          engineVersion: args.engineVersion,
          positions: args.positions,
          whiteAccuracy: args.summary.whiteAccuracy,
          blackAccuracy: args.summary.blackAccuracy,
          whiteGameRating: args.summary.whiteGameRating,
          blackGameRating: args.summary.blackGameRating,
          phases: args.summary.phases,
          opening: args.summary.opening,
          takeaways: args.summary.takeaways,
        },
    counts: shouldKeepExistingAnalysis ? existing.counts : sumCounts(args.summary),
    starred: existing?.starred ?? false,
    notes: existing?.notes ?? "",
    tags: existing?.tags ?? [],
    blunderMastery: existing?.blunderMastery ?? {},
    savedAt: existing?.savedAt ?? now,
    lastOpenedAt: now,
  };

  return saveGameRecord(record);
}

/** Save an unanalyzed game manually into the Library */
export async function saveUnanalyzedGame(
  game: ParsedGame,
  source?: GameSource,
): Promise<SavedGameRecord> {
  const id = normalizePgnId(game.pgn);
  const existing = await getSavedGame(id);
  const now = new Date().toISOString();
  if (existing) {
    return saveGameRecord({ ...existing, lastOpenedAt: now });
  }
  const record: SavedGameRecord = {
    id,
    pgn: game.pgn,
    headers: {
      white: game.white,
      black: game.black,
      whiteElo: game.whiteElo,
      blackElo: game.blackElo,
      result: game.result,
      date: game.date,
      event: game.event,
      timeControl: game.timeControl,
      eco: game.eco,
      opening: game.opening,
      source: inferGameSource(game.pgn, source),
    },
    analysis: null,
    counts: emptySavedCounts(),
    starred: false,
    notes: "",
    tags: [],
    savedAt: now,
    lastOpenedAt: now,
  };
  return saveGameRecord(record);
}

export async function updateGameMeta(
  id: string,
  patch: Partial<Pick<SavedGameRecord, "starred" | "notes" | "tags" | "lastOpenedAt">>,
): Promise<SavedGameRecord | null> {
  const existing = await getSavedGame(id);
  if (!existing) return null;
  return saveGameRecord({ ...existing, ...patch });
}

export async function exportLibraryJson(): Promise<string> {
  const games = await listSavedGames();
  return JSON.stringify(
    {
      app: "Chessley",
      version: 1,
      exportedAt: new Date().toISOString(),
      games,
    },
    null,
    2,
  );
}

export async function importLibraryJson(jsonStr: string): Promise<number> {
  const parsed = JSON.parse(jsonStr) as { games?: SavedGameRecord[] } | SavedGameRecord[];
  const list = Array.isArray(parsed) ? parsed : parsed.games || [];
  let count = 0;
  for (const item of list) {
    if (!item || typeof item.pgn !== "string" || !item.headers) continue;
    const id = item.id || normalizePgnId(item.pgn);
    await saveGameRecord({
      ...item,
      id,
      counts: item.counts || emptySavedCounts(),
      starred: Boolean(item.starred),
      notes: item.notes || "",
      tags: Array.isArray(item.tags) ? item.tags : [],
      savedAt: item.savedAt || new Date().toISOString(),
      lastOpenedAt: item.lastOpenedAt || new Date().toISOString(),
    });
    count += 1;
  }
  return count;
}

export async function markBlunderFixed(gameId: string, ply: number): Promise<SavedGameRecord | null> {
  const existing = await getSavedGame(gameId);
  if (!existing) return null;
  const mastery = { ...(existing.blunderMastery || {}) };
  const prev = mastery[ply];
  mastery[ply] = {
    fixedAt: new Date().toISOString(),
    attempts: (prev?.attempts ?? 0) + 1,
  };
  return saveGameRecord({ ...existing, blunderMastery: mastery });
}

export async function recordBlunderAttempt(gameId: string, ply: number): Promise<SavedGameRecord | null> {
  const existing = await getSavedGame(gameId);
  if (!existing) return null;
  const mastery = { ...(existing.blunderMastery || {}) };
  const prev = mastery[ply];
  mastery[ply] = {
    fixedAt: prev?.fixedAt ?? null,
    attempts: (prev?.attempts ?? 0) + 1,
  };
  return saveGameRecord({ ...existing, blunderMastery: mastery });
}

export function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
