"use client";

import React, { useMemo, useState, useRef } from "react";
import {
  Search,
  Star,
  Download,
  Upload,
  Trash2,
  FolderOpen,
  Tag,
  StickyNote,
  FileText,
  FileDown,
  Bookmark,
  Check,
  BarChart3,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react";
import type { GameSource, SavedGameRecord } from "@/lib/storage/gameLibrary";
import { exportLibraryJson, triggerDownload } from "@/lib/storage/gameLibrary";
import { parsePgn } from "@/lib/chess/pgn";
import { buildAnnotatedPgn } from "@/lib/chess/annotatedPgn";
import { buildProgressiveReview } from "@/lib/analysis/reviewBuilder";
import { computeLibraryInsights } from "@/lib/analysis/libraryStats";
import type { PositionEvaluation } from "@/lib/engine/types";
import { ArrowRelay, DrawCheckIcon } from "@/components/MicroInteractions";

type SortMode = "recent" | "date" | "acc-high" | "acc-low";
type ResultFilter = "all" | "1-0" | "0-1" | "1/2-1/2";
type SourceFilter = "all" | GameSource;
type HighlightFilter = "none" | "brilliant" | "blunder";

interface LibraryPanelProps {
  games: SavedGameRecord[];
  activeGameId: string | null;
  onOpenGame: (record: SavedGameRecord) => void;
  onToggleStar: (id: string) => void;
  onUpdateNotesTags: (id: string, notes: string, tags: string[]) => void;
  onDeleteGame: (record: SavedGameRecord) => void;
  onImportJson: (jsonStr: string) => Promise<number>;
  onSaveCurrentGame: () => void;
  currentGameSaved: boolean;
}

function formatDateLabel(raw: string): string {
  if (!raw) return "—";
  const normalized = raw.replace(/\./g, "-");
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function LibraryPanel({
  games,
  activeGameId,
  onOpenGame,
  onToggleStar,
  onUpdateNotesTags,
  onDeleteGame,
  onImportJson,
  onSaveCurrentGame,
  currentGameSaved,
}: LibraryPanelProps) {
  const [search, setSearch] = useState("");
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const [highlightFilter, setHighlightFilter] = useState<HighlightFilter>("none");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [collapsingId, setCollapsingId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState("");
  const [draftTags, setDraftTags] = useState("");
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [insightsOpen, setInsightsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const insights = useMemo(() => computeLibraryInsights(games), [games]);

  const handleExportAnnotated = (g: SavedGameRecord, safeName: string) => {
    try {
      const parsed = parsePgn(g.pgn);
      const evalMap = new Map<number, PositionEvaluation>();
      for (const pos of g.analysis?.positions ?? []) {
        evalMap.set(pos.ply, pos);
      }
      const { analyzedMoves, summary } = buildProgressiveReview(parsed, evalMap);
      const annotated = buildAnnotatedPgn(parsed, analyzedMoves, summary);
      triggerDownload(`${safeName}_annotated.pgn`, annotated, "application/x-chess-pgn");
    } catch {
      triggerDownload(`${safeName}.pgn`, g.pgn, "application/x-chess-pgn");
    }
  };

  const handleDeleteWithCollapse = (g: SavedGameRecord) => {
    setCollapsingId(g.id);
    window.setTimeout(() => {
      setCollapsingId((cur) => (cur === g.id ? null : cur));
      onDeleteGame(g);
    }, 180);
  };

  const resetFilters = () => {
    setSearch("");
    setOnlyStarred(false);
    setSourceFilter("all");
    setResultFilter("all");
    setHighlightFilter("none");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return games
      .filter((g) => {
        if (onlyStarred && !g.starred) return false;
        if (sourceFilter !== "all" && g.headers.source !== sourceFilter) return false;
        if (resultFilter !== "all" && g.headers.result !== resultFilter) return false;
        if (highlightFilter === "brilliant" && g.counts.brilliant === 0) return false;
        if (highlightFilter === "blunder" && g.counts.blunder === 0) return false;
        if (q) {
          const hay = [
            g.headers.white,
            g.headers.black,
            g.headers.opening,
            g.headers.eco,
            g.headers.event,
            g.notes,
            ...g.tags,
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === "recent") return b.lastOpenedAt.localeCompare(a.lastOpenedAt);
        if (sortMode === "date") return (b.headers.date || "").localeCompare(a.headers.date || "");
        const avgA = a.analysis ? (a.analysis.whiteAccuracy + a.analysis.blackAccuracy) / 2 : -1;
        const avgB = b.analysis ? (b.analysis.whiteAccuracy + b.analysis.blackAccuracy) / 2 : -1;
        return sortMode === "acc-high" ? avgB - avgA : avgA - avgB;
      });
  }, [games, search, onlyStarred, sourceFilter, resultFilter, highlightFilter, sortMode]);

  const handleExportAll = async () => {
    const json = await exportLibraryJson();
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(`chessley-library-${stamp}.json`, json, "application/json");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const count = await onImportJson(text);
      setImportMsg(`Imported ${count} game${count === 1 ? "" : "s"}.`);
      setTimeout(() => setImportMsg(null), 3500);
    } catch {
      setImportMsg("Invalid backup JSON file.");
      setTimeout(() => setImportMsg(null), 3500);
    }
  };

  const startEditing = (g: SavedGameRecord) => {
    setEditingId(g.id);
    setDraftNotes(g.notes);
    setDraftTags(g.tags.join(", "));
  };

  const saveEditing = (id: string) => {
    const tags = draftTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    onUpdateNotesTags(id, draftNotes.trim(), tags);
    setEditingId(null);
  };

  const pill = (active: boolean) =>
    `px-2 py-1 rounded-lg text-[10px] font-semibold border transition shrink-0 ${
      active
        ? "bg-slate-900 text-white border-slate-900"
        : "bg-white/75 text-slate-600 border-slate-200 hover:bg-white hover:text-slate-900"
    }`;

  return (
    <div className="space-y-3">
      {/* Top Actions Bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="text-xs font-bold text-slate-700">
          {games.length} Saved Game{games.length === 1 ? "" : "s"}
          <span className="ml-1.5 font-normal text-slate-400">· Offline IndexedDB</span>
        </div>
        <div className="flex items-center gap-1.5">
          {!currentGameSaved && (
            <button
              type="button"
              onClick={onSaveCurrentGame}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 text-[11px] font-semibold transition"
              title="Save current game into Library"
            >
              <Bookmark size={12} />
              <span>Save Current</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportAll}
            disabled={games.length === 0}
            aria-describedby={games.length === 0 ? "library-backup-why" : undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/80 hover:bg-white text-slate-700 px-2 py-1 text-[11px] font-medium disabled:opacity-40 transition"
            title={
              games.length === 0
                ? "Save or analyze at least one game before exporting a JSON backup"
                : "Export Library JSON backup"
            }
          >
            <Download size={12} />
            <span className="hidden sm:inline">Backup</span>
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white/80 hover:bg-white text-slate-700 px-2 py-1 text-[11px] font-medium transition"
            title="Import Library JSON backup"
          >
            <Upload size={12} />
            <span className="hidden sm:inline">Restore</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              handleImportFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {importMsg && (
        <div className="animate-badge-pop rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-medium text-emerald-800 flex items-center gap-1.5">
          <DrawCheckIcon className="w-3.5 h-3.5" />
          <span>{importMsg}</span>
        </div>
      )}

      {/* Search + Sort */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <label htmlFor="library-search" className="sr-only">
            Search saved games
          </label>
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            id="library-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player, opening, ECO, tag, note..."
            className="w-full rounded-xl border border-slate-200 bg-white/90 pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-400"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <select
          value={sortMode}
          onChange={(e) => setSortMode(e.target.value as SortMode)}
          className="rounded-xl border border-slate-200 bg-white/90 px-2 py-1.5 text-[11px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
          aria-label="Sort library"
        >
          <option value="recent">Recent</option>
          <option value="date">Date Played</option>
          <option value="acc-high">Highest Acc</option>
          <option value="acc-low">Lowest Acc</option>
        </select>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          aria-pressed={onlyStarred}
          onClick={() => setOnlyStarred((s) => !s)}
          className={`inline-flex items-center gap-1 ${pill(onlyStarred)}`}
        >
          <Star size={10} fill={onlyStarred ? "currentColor" : "none"} />
          <span>Starred</span>
          {onlyStarred && <Check size={10} />}
        </button>

        {(["all", "chesscom", "lichess", "pgn"] as const).map((src) => {
          const active = sourceFilter === src;
          return (
            <button
              key={src}
              type="button"
              aria-pressed={active}
              onClick={() => setSourceFilter(src)}
              className={`inline-flex items-center gap-1 ${pill(active)}`}
            >
              {active && <Check size={10} />}
              <span>
                {src === "all"
                  ? "All"
                  : src === "chesscom"
                    ? "Chess.com"
                    : src === "lichess"
                      ? "Lichess"
                      : "PGN"}
              </span>
            </button>
          );
        })}

        <select
          value={resultFilter}
          onChange={(e) => setResultFilter(e.target.value as ResultFilter)}
          className="rounded-lg border border-slate-200 bg-white/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600"
          aria-label="Filter by result"
        >
          <option value="all">Result: Any</option>
          <option value="1-0">1-0</option>
          <option value="0-1">0-1</option>
          <option value="1/2-1/2">½-½</option>
        </select>

        <button
          type="button"
          aria-pressed={highlightFilter === "brilliant"}
          onClick={() => setHighlightFilter((h) => (h === "brilliant" ? "none" : "brilliant"))}
          className={`inline-flex items-center gap-1 ${pill(highlightFilter === "brilliant")}`}
        >
          {highlightFilter === "brilliant" && <Check size={10} />}
          <span>Has !!</span>
        </button>
        <button
          type="button"
          aria-pressed={highlightFilter === "blunder"}
          onClick={() => setHighlightFilter((h) => (h === "blunder" ? "none" : "blunder"))}
          className={`inline-flex items-center gap-1 ${pill(highlightFilter === "blunder")}`}
        >
          {highlightFilter === "blunder" && <Check size={10} />}
          <span>Has ??</span>
        </button>
      </div>

      {/* Collapsible Cross-Game Opening & Habit Insights */}
      {insights.analyzedGames > 0 && (
        <div className="rounded-xl border border-slate-200/80 bg-white/75 overflow-hidden">
          <button
            type="button"
            onClick={() => setInsightsOpen((o) => !o)}
            aria-expanded={insightsOpen}
            className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 hover:bg-white transition"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <BarChart3 size={12} className="text-teal-600 shrink-0" />
              <span className="truncate">
                Insights: Avg {insights.overallAvgAccuracy?.toFixed(1) ?? "—"}%
                {insights.topOpenings[0] ? ` · Top: ${insights.topOpenings[0].eco}` : ""}
                {insights.topMotifs[0] ? ` · Leak: ${insights.topMotifs[0].motif}` : ""}
              </span>
            </span>
            {insightsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {insightsOpen && (
            <div className="px-3 pb-2.5 pt-1 border-t border-slate-200/60 space-y-2 text-[11px]">
              {insights.topOpenings.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Top Openings (click to filter)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {insights.topOpenings.map((op) => (
                      <button
                        key={op.eco + op.name}
                        type="button"
                        onClick={() => setSearch(op.eco !== "—" ? op.eco : op.name)}
                        className="rounded-lg border border-amber-200 bg-amber-50/80 hover:bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900 transition"
                        title={`${op.name} — ${op.wins}W / ${op.draws}D / ${op.losses}L`}
                      >
                        <span className="font-mono font-bold">{op.eco}</span> · {op.games}g ·{" "}
                        <span className="font-mono">{op.avgAccuracy}%</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {insights.topMotifs.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Recurring Habit Leaks
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {insights.topMotifs.map((m) => (
                      <span
                        key={m.motif}
                        className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800"
                      >
                        {m.motif} <span className="font-mono">×{m.count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cards List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-6 text-center space-y-2">
          <FolderOpen size={22} className="mx-auto text-slate-500" />
          <div className="text-xs font-semibold text-slate-800">
            {games.length === 0 ? "Your Game Library is empty" : "No games match your filters"}
          </div>
          <p className="max-w-[65ch] mx-auto text-[11px] text-slate-600 leading-snug">
            {games.length === 0
              ? "Analyze any game or import from Chess.com/Lichess to auto-save it here for instant offline reopening."
              : `No saved games matched ${search ? `"${search}"` : "the selected filters"}.`}
          </p>
          {games.length > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 text-[11px] font-semibold transition"
            >
              Clear Search &amp; Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((g, idx) => {
            const isActive = g.id === activeGameId;
            const isEditing = editingId === g.id;
            const isCollapsing = collapsingId === g.id;
            const safeName = `${g.headers.white}_vs_${g.headers.black}`.replace(/[^a-zA-Z0-9_-]/g, "_");

            return (
              <div
                key={g.id}
                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                className={`animate-stagger-in card-interactive rounded-2xl border p-3 space-y-2 transition-[opacity,transform,max-height] duration-200 overflow-hidden ${
                  isCollapsing ? "opacity-0 scale-95 max-h-0 py-0 border-transparent" : "max-h-[420px]"
                } ${
                  isActive
                    ? "bg-blue-50/60 border-blue-300 shadow-xs"
                    : "bg-white/85 border-slate-200/80 hover:bg-white"
                }`}
              >
                {/* Header row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 flex-wrap">
                      <span className="truncate">
                        {g.headers.white}
                        {g.headers.whiteElo ? (
                          <span className="font-mono font-normal text-slate-500 ml-0.5">
                            ({g.headers.whiteElo})
                          </span>
                        ) : null}
                      </span>
                      <span className="text-slate-400 font-normal">vs</span>
                      <span className="truncate">
                        {g.headers.black}
                        {g.headers.blackElo ? (
                          <span className="font-mono font-normal text-slate-500 ml-0.5">
                            ({g.headers.blackElo})
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 flex-wrap">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600 uppercase">
                        {g.headers.source}
                      </span>
                      <span className="font-mono font-semibold text-slate-700">{g.headers.result}</span>
                      <span>{formatDateLabel(g.headers.date)}</span>
                      {g.headers.opening && (
                        <span className="truncate max-w-[180px]">
                          {g.headers.eco ? `${g.headers.eco} · ` : ""}
                          {g.headers.opening}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onToggleStar(g.id)}
                    className={`p-1 rounded-lg transition ${
                      g.starred ? "text-amber-500" : "text-slate-300 hover:text-amber-400"
                    }`}
                    title={g.starred ? "Unstar" : "Star game"}
                  >
                    <Star
                      size={14}
                      fill={g.starred ? "currentColor" : "none"}
                      className={g.starred ? "animate-liquid-slosh" : ""}
                    />
                  </button>
                </div>

                {/* Metrics row */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {g.analysis ? (
                      <>
                        <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800">
                          W {g.analysis.whiteAccuracy.toFixed(1)}%
                        </span>
                        <span className="rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          B {g.analysis.blackAccuracy.toFixed(1)}%
                        </span>
                        <span className="rounded-md bg-blue-50 border border-blue-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700">
                          D{g.analysis.depth}
                        </span>
                        {g.counts.brilliant > 0 && (
                          <span className="rounded-md bg-teal-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {g.counts.brilliant}!!
                          </span>
                        )}
                        {g.counts.blunder > 0 && (
                          <span className="rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                            {g.counts.blunder}??
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                        Not analyzed yet
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 w-full mt-1">
                    {/* Separate destructive delete on far left away from Open */}
                    <button
                      type="button"
                      onClick={() => handleDeleteWithCollapse(g)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 transition"
                      title="Delete game"
                    >
                      <Trash2 size={12} />
                      <span>Delete</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : startEditing(g))}
                        className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        title="Notes & Tags"
                      >
                        <StickyNote size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerDownload(`${safeName}.pgn`, g.pgn, "application/x-chess-pgn")}
                        className="p-1 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition"
                        title="Export raw .pgn"
                      >
                        <FileText size={13} />
                      </button>
                      {g.analysis && (
                        <button
                          type="button"
                          onClick={() => handleExportAnnotated(g, safeName)}
                          className="p-1 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition"
                          title="Export annotated .pgn (NAG + %eval + notes)"
                        >
                          <FileDown size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenGame(g)}
                        className="group btn-trace-outline arrow-relay-trigger ml-1 inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-blue-600 text-white px-2.5 py-1 text-[11px] font-semibold transition active:scale-95"
                      >
                        <span>Open</span>
                        <ArrowRelay className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tags & Notes display */}
                {!isEditing && (g.tags.length > 0 || g.notes) && (
                  <div className="space-y-1 pt-1 border-t border-slate-200/60">
                    {g.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        <Tag size={10} className="text-slate-400" />
                        {g.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-full bg-violet-50 border border-violet-200 px-1.5 py-0.5 text-[9px] font-semibold text-violet-700"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                    {g.notes && (
                      <p className="text-[11px] text-slate-600 italic leading-snug">{g.notes}</p>
                    )}
                  </div>
                )}

                {/* Inline Notes & Tags editor */}
                {isEditing && (
                  <div className="space-y-2 pt-2 border-t border-slate-200/70">
                    <div className="space-y-1">
                      <label
                        htmlFor={`library-notes-${g.id}`}
                        className="block text-[10px] font-semibold text-slate-600"
                      >
                        Study Notes
                      </label>
                      <textarea
                        id={`library-notes-${g.id}`}
                        value={draftNotes}
                        onChange={(e) => setDraftNotes(e.target.value)}
                        rows={2}
                        placeholder="Add personal takeaway or study note..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`library-tags-${g.id}`}
                        className="block text-[10px] font-semibold text-slate-600"
                      >
                        Tags (comma-separated)
                      </label>
                      <input
                        id={`library-tags-${g.id}`}
                        type="text"
                        value={draftTags}
                        onChange={(e) => setDraftTags(e.target.value)}
                        placeholder="e.g., endgame, sicilian, tactic"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                      />
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-md px-2 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEditing(g.id)}
                        className="rounded-md bg-slate-900 text-white px-2.5 py-0.5 text-[10px] font-semibold hover:bg-slate-800"
                      >
                        Save Note
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
