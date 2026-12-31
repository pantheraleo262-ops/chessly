"use client";

import React, { useState, useRef } from "react";
import {
  X,
  User,
  Link2,
  FileText,
  Search,
  Upload,
  Loader2,
  AlertCircle,
  ExternalLink,
  ArrowRight,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { GameSummary, UrlImportResponse } from "@/lib/import/types";
import type { GameSource } from "@/lib/storage/gameLibrary";
import { SAMPLE_GAMES } from "@/lib/chess/sampleGames";
import { parsePgn } from "@/lib/chess/pgn";
import {
  ArrowRelay,
  DrawCheckIcon,
  LiftTiltCard,
  SlidingTabBar,
} from "@/components/MicroInteractions";

interface ImportModalProps {
  open: boolean;
  isOnline?: boolean;
  onClose: () => void;
  onSelectGame: (pgn: string, opts?: { flipBoard?: boolean; source?: GameSource }) => void;
}

type TabId = "username" | "url" | "pgn";
type Platform = "chesscom" | "lichess";

const LS_PLATFORM = "chessley_last_platform";
const LS_CHESSCOM_USER = "chessley_last_chesscom_user";
const LS_LICHESS_USER = "chessley_last_lichess_user";

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function ImportModal({ open, isOnline = true, onClose, onSelectGame }: ImportModalProps) {
  const [tab, setTab] = useState<TabId>("username");
  const [platform, setPlatform] = useState<Platform>(() => {
    if (typeof window === "undefined") return "chesscom";
    return window.localStorage.getItem(LS_PLATFORM) === "lichess" ? "lichess" : "chesscom";
  });
  const [username, setUsername] = useState(() => {
    if (typeof window === "undefined") return "";
    const p = window.localStorage.getItem(LS_PLATFORM) === "lichess" ? "lichess" : "chesscom";
    return window.localStorage.getItem(p === "chesscom" ? LS_CHESSCOM_USER : LS_LICHESS_USER) || "";
  });
  const [games, setGames] = useState<GameSummary[]>([]);
  const [loadingGames, setLoadingGames] = useState(false);
  const [gamesError, setGamesError] = useState<string | null>(null);

  const [gameUrl, setGameUrl] = useState("");
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [urlFallback, setUrlFallback] = useState<UrlImportResponse | null>(null);

  const [pgnText, setPgnText] = useState("");
  const [pgnError, setPgnError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const switchPlatform = (next: Platform) => {
    setPlatform(next);
    setGames([]);
    setGamesError(null);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LS_PLATFORM, next);
      const saved =
        window.localStorage.getItem(next === "chesscom" ? LS_CHESSCOM_USER : LS_LICHESS_USER) ||
        "";
      setUsername(saved);
    }
  };

  const fetchGames = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = username.trim();
    if (!cleaned) {
      setGamesError("Enter a username to search recent games.");
      return;
    }
    setLoadingGames(true);
    setGamesError(null);
    setGames([]);

    try {
      const endpoint =
        platform === "lichess"
          ? `/api/import/lichess/games?username=${encodeURIComponent(cleaned)}&max=20`
          : `/api/import/chesscom/games?username=${encodeURIComponent(cleaned)}&max=20`;
      const res = await fetch(endpoint);
      const data = (await res.json()) as { games?: GameSummary[]; error?: string };
      if (!res.ok) {
        setGamesError(data.error || `Failed to load games (${res.status}).`);
        return;
      }
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LS_PLATFORM, platform);
        window.localStorage.setItem(
          platform === "chesscom" ? LS_CHESSCOM_USER : LS_LICHESS_USER,
          cleaned,
        );
      }
      setGames(data.games || []);
      if ((data.games || []).length === 0) {
        setGamesError("No recent standard games found for this user.");
      }
    } catch (err) {
      setGamesError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoadingGames(false);
    }
  };

  const handleImportUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = gameUrl.trim();
    if (!trimmed) {
      setUrlError("Paste a Lichess or Chess.com game URL (e.g., https://lichess.org/AbCd1234).");
      return;
    }
    const lower = trimmed.toLowerCase();
    if (!lower.includes("lichess.org/") && !lower.includes("chess.com/")) {
      setUrlError(
        "Unrecognized URL — include lichess.org/{gameId} or chess.com/game/live/{id}.",
      );
      return;
    }
    setLoadingUrl(true);
    setUrlError(null);
    setUrlFallback(null);

    try {
      const savedChessCom =
        typeof window !== "undefined" ? window.localStorage.getItem(LS_CHESSCOM_USER) || "" : "";
      const res = await fetch("/api/import/url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed, chessComUsername: savedChessCom }),
      });
      const data = (await res.json()) as UrlImportResponse;
      if (data.ok && data.pgn) {
        onSelectGame(data.pgn, { flipBoard: data.flipBoard, source: data.platform });
        onClose();
        return;
      }
      if (data.fallbackRequired) {
        setUrlFallback(data);
        return;
      }
      setUrlError(data.error || "Could not import game URL.");
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoadingUrl(false);
    }
  };

  const handleAnalyzePgn = (raw?: string) => {
    const candidate = (raw ?? pgnText).trim();
    setPgnError(null);
    try {
      parsePgn(candidate);
      onSelectGame(candidate, { source: "pgn" });
      onClose();
    } catch (err) {
      setPgnError(err instanceof Error ? err.message : "Invalid PGN.");
    }
  };

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      setPgnText(content);
      setPgnError(null);
    };
    reader.onerror = () => setPgnError("Failed to read file.");
    reader.readAsText(file);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/35 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-mask-reveal w-full max-w-2xl max-h-[88vh] flex flex-col glass-panel-strong rounded-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Import Game</h2>
            <p className="text-xs text-slate-500">
              Sync from Chess.com or Lichess, paste a URL, or upload a PGN file.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-slate-500 hover:text-slate-900 transition"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sliding Tabs (fileOK Tab Pill Glide) */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-200/60 bg-white/40">
          <SlidingTabBar
            activeTab={tab}
            onChange={(id) => setTab(id as TabId)}
            tabs={[
              { id: "username", label: "Username Sync", icon: <User size={14} /> },
              { id: "url", label: "Paste Game URL", icon: <Link2 size={14} /> },
              { id: "pgn", label: "PGN / Upload", icon: <FileText size={14} /> },
            ]}
          />
        </div>

        {/* Content */}
        <div key={tab} className="animate-tab-fade flex-1 overflow-y-auto p-6 space-y-4">
          {/* TAB 1: USERNAME SYNC */}
          {tab === "username" && (
            <div className="space-y-4">
              {!isOnline && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <WifiOff size={14} className="shrink-0" />
                  <span>
                    You&apos;re offline — live Chess.com &amp; Lichess syncing requires internet. Use{" "}
                    <button
                      type="button"
                      onClick={() => setTab("pgn")}
                      className="font-semibold underline"
                    >
                      PGN / Upload
                    </button>{" "}
                    or your saved Library instead.
                  </span>
                </div>
              )}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">Platform</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={platform === "chesscom"}
                    onClick={() => switchPlatform("chesscom")}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition inline-flex items-center justify-center gap-1.5 ${
                      platform === "chesscom"
                        ? "bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-500/25 shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {platform === "chesscom" && <DrawCheckIcon className="w-3.5 h-3.5" />}
                    <span>Chess.com</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={platform === "lichess"}
                    onClick={() => switchPlatform("lichess")}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition inline-flex items-center justify-center gap-1.5 ${
                      platform === "lichess"
                        ? "bg-slate-900 text-white border-slate-900 ring-2 ring-slate-900/20 shadow-sm"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    {platform === "lichess" && <DrawCheckIcon className="w-3.5 h-3.5" />}
                    <span>Lichess</span>
                  </button>
                </div>
              </div>

              <form onSubmit={fetchGames} className="space-y-1.5">
                <label htmlFor="import-username" className="block text-xs font-semibold text-slate-700">
                  {platform === "chesscom" ? "Chess.com Username" : "Lichess Username"}
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    />
                    <input
                      id="import-username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder={
                        platform === "chesscom"
                          ? "e.g., MagnusCarlsen or hikaru"
                          : "e.g., DrNykterstein or EricRosen"
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loadingGames}
                    className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 disabled:opacity-60 shadow-tinted-dark transition shrink-0"
                  >
                    {loadingGames && <Loader2 size={14} className="animate-spin" />}
                    <span>Fetch 20</span>
                  </button>
                </div>
              </form>

              {gamesError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{gamesError}</span>
                </div>
              )}

              {games.length > 0 && (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {games.map((g) => {
                    const badgeStyle =
                      g.userResult === "win"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : g.userResult === "loss"
                          ? "bg-red-50 text-red-700 border-red-200"
                          : "bg-slate-100 text-slate-600 border-slate-200";
                    const badgeText =
                      g.userResult === "win" ? "Win" : g.userResult === "loss" ? "Loss" : "Draw";

                    return (
                      <div
                        key={g.id}
                        className="rounded-xl border border-slate-200/80 bg-white/85 hover:bg-white p-3 flex items-center justify-between gap-3 transition"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 flex-wrap">
                            <span className="truncate">
                              <span className="inline-block w-2 h-2 rounded-xs bg-white border border-slate-400 mr-1.5 align-middle" />
                              {g.white.name}
                              {g.white.rating ? (
                                <span className="font-mono font-normal text-slate-500 ml-1">
                                  ({g.white.rating})
                                </span>
                              ) : null}
                            </span>
                            <span className="text-slate-400 font-normal">vs</span>
                            <span className="truncate">
                              <span className="inline-block w-2 h-2 rounded-xs bg-slate-800 mr-1.5 align-middle" />
                              {g.black.name}
                              {g.black.rating ? (
                                <span className="font-mono font-normal text-slate-500 ml-1">
                                  ({g.black.rating})
                                </span>
                              ) : null}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 flex-wrap">
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                              {g.timeClass} · {g.timeControl}
                            </span>
                            <span>{formatShortDate(g.date)}</span>
                            <span className={`rounded-md border px-1.5 py-0.5 font-semibold ${badgeStyle}`}>
                              {badgeText}
                            </span>
                            {g.opening && (
                              <span className="truncate max-w-[200px] text-slate-400">
                                {g.opening}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectGame(g.pgn, {
                              flipBoard: g.userPerspective === "b",
                              source: g.platform,
                            });
                            onClose();
                          }}
                          className="group arrow-relay-trigger inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold shrink-0 transition active:scale-95"
                        >
                          <span>Analyze</span>
                          <ArrowRelay className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PASTE URL */}
          {tab === "url" && (
            <div className="space-y-4">
              {!isOnline && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-center gap-2">
                  <WifiOff size={14} className="shrink-0" />
                  <span>You&apos;re offline — fetching game URLs requires an internet connection.</span>
                </div>
              )}
              <p className="text-xs text-slate-600 leading-relaxed max-w-[65ch]">
                Paste a direct Lichess URL (e.g.{" "}
                <code className="font-mono text-[11px] bg-slate-100 px-1.5 py-0.5 rounded">
                  lichess.org/AbCd1234/black
                </code>
                ) to fetch and auto-flip the board. Chess.com URLs are checked against your last
                searched username&apos;s official PubAPI archives.
              </p>
              <form onSubmit={handleImportUrl} className="space-y-1.5">
                <label htmlFor="import-game-url" className="block text-xs font-semibold text-slate-700">
                  Game URL (Lichess or Chess.com)
                </label>
                <div className="flex gap-2">
                  <input
                    id="import-game-url"
                    type="text"
                    value={gameUrl}
                    aria-invalid={Boolean(urlError)}
                    onChange={(e) => {
                      setGameUrl(e.target.value);
                      setUrlError(null);
                      setUrlFallback(null);
                    }}
                    placeholder="https://lichess.org/... or https://www.chess.com/game/live/..."
                    className={`flex-1 rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                      urlError
                        ? "border-red-400 focus:ring-red-500/25 focus:border-red-500"
                        : "border-slate-300 focus:ring-blue-500/30 focus:border-blue-500"
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={loadingUrl}
                    className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2.5 text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 disabled:opacity-60 shadow-tinted-dark transition shrink-0"
                  >
                    {loadingUrl && <Loader2 size={14} className="animate-spin" />}
                    <span>Import</span>
                  </button>
                </div>
              </form>

              {urlError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{urlError}</span>
                </div>
              )}

              {urlFallback && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 space-y-3 text-xs text-amber-900">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ExternalLink size={14} />
                    <span>Chess.com Direct Single-Game Restriction</span>
                  </div>
                  <p className="leading-relaxed text-amber-800">{urlFallback.reason}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPlatform("chesscom");
                        setTab("username");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-900 text-white px-3 py-1.5 font-semibold hover:bg-amber-800 transition"
                    >
                      <span>Use Username Sync</span>
                      <ArrowRight size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("pgn")}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white text-amber-900 px-3 py-1.5 font-semibold hover:bg-amber-100/60 transition"
                    >
                      <span>Paste PGN Instead</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PGN / FILE UPLOAD + SAMPLE GAMES */}
          {tab === "pgn" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="import-pgn-text" className="text-xs font-semibold text-slate-700">
                    Raw PGN Text
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700"
                  >
                    <Upload size={13} />
                    <span>Upload .pgn file</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pgn,text/plain"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                </div>
                <textarea
                  id="import-pgn-text"
                  value={pgnText}
                  aria-invalid={Boolean(pgnError)}
                  onChange={(e) => {
                    setPgnText(e.target.value);
                    setPgnError(null);
                  }}
                  rows={6}
                  placeholder={`[Event "Live Chess"]\n[White "Player1"]\n[Black "Player2"]\n\n1. e4 e5 2. Nf3 Nc6 ...`}
                  className={`w-full rounded-xl border bg-white p-3 font-mono text-xs text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                    pgnError
                      ? "border-red-400 focus:ring-red-500/25 focus:border-red-500"
                      : "border-slate-300 focus:ring-blue-500/30 focus:border-blue-500"
                  }`}
                />
                {pgnError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{pgnError}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3">
                  {!pgnText.trim() ? (
                    <span id="pgn-disabled-why" className="text-[11px] text-slate-600">
                      Paste PGN text or upload a .pgn file above to enable analysis.
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    disabled={!pgnText.trim()}
                    aria-describedby={!pgnText.trim() ? "pgn-disabled-why" : undefined}
                    onClick={() => handleAnalyzePgn()}
                    className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-40 shadow-tinted-dark transition"
                  >
                    Validate &amp; Analyze PGN
                  </button>
                </div>
              </div>

              <div className="border-t border-slate-200/80 pt-4 space-y-2">
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-teal-600" />
                  <span>Preloaded Sample Games (Offline Instant Test)</span>
                </div>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {SAMPLE_GAMES.map((sg, idx) => (
                    <LiftTiltCard key={sg.id}>
                      <button
                        type="button"
                        onClick={() => handleAnalyzePgn(sg.pgn)}
                        style={{ animationDelay: `${idx * 50}ms` }}
                        className="animate-stagger-in h-full w-full text-left rounded-xl border border-slate-200 bg-white/85 hover:bg-white hover:border-blue-300 p-3 space-y-1 transition shadow-xs"
                      >
                        <span className="inline-block rounded-md bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 text-[10px] font-semibold">
                          {sg.tag}
                        </span>
                        <div className="text-xs font-bold text-slate-900 leading-snug">{sg.title}</div>
                        <div className="text-[11px] text-slate-500 leading-snug">{sg.subtitle}</div>
                      </button>
                    </LiftTiltCard>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
