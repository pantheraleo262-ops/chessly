"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Cpu,
  Upload,
  ChevronDown,
  Square,
  RefreshCw,
  Sparkles,
  DownloadCloud,
  WifiOff,
  Flame,
  LayoutGrid,
  BookOpen,
} from "lucide-react";
import type { EngineSettings, EngineStatus } from "@/lib/engine/types";
import type { UserPreferences } from "@/lib/preferences/userPrefs";
import {
  BlurIconSwap,
  DrawCheckIcon,
  LetterRoll,
  MagneticButton,
} from "@/components/MicroInteractions";
import { SoundFeelPopover } from "@/components/SoundFeelPopover";

interface HeaderBarProps {
  activeRoute?: "analyzer" | "blunders" | "guide";
  unmasteredBlundersCount?: number;
  engineStatus: EngineStatus | null;
  settings: EngineSettings;
  onChangeSettings: (next: Partial<EngineSettings>) => void;
  prefs: UserPreferences;
  onChangePrefs: (patch: Partial<UserPreferences>) => void;
  onOpenImport?: () => void;
  onStopEngine?: () => void;
  onAnalyzeCurrent?: () => void;
  isAnalyzing?: boolean;
  analysisProgress?: { done: number; total: number; pass?: 1 | 2 } | null;
  loadedFromCache?: boolean;
  loadedAnalysisDepth?: number | null;
  hasGame?: boolean;
  isOnline?: boolean;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
}

export function HeaderBar({
  activeRoute = "analyzer",
  unmasteredBlundersCount = 0,
  engineStatus,
  settings,
  onChangeSettings,
  prefs,
  onChangePrefs,
  onOpenImport,
  onStopEngine,
  onAnalyzeCurrent,
  isAnalyzing = false,
  analysisProgress = null,
  loadedFromCache = false,
  loadedAnalysisDepth,
  hasGame = false,
  isOnline = true,
  canInstallPwa = false,
  onInstallPwa,
}: HeaderBarProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [popoverOpen]);

  const isNative = engineStatus?.backend === "native" && engineStatus.available;
  const backendLabel = isNative ? "Local Native" : "Stockfish WASM · Offline Ready";

  const shortVersion = isNative
    ? (engineStatus?.version || "Stockfish 19").replace(/Stockfish\s+/i, "SF ")
    : "SF 19 WASM";

  return (
    <header className="sticky top-0 z-40 shrink-0 h-14 px-2 sm:px-5 flex items-center">
      <div className="max-w-[1440px] w-full mx-auto glass-panel rounded-2xl px-2 sm:px-4 py-1.5 flex items-center justify-between gap-1.5 sm:gap-2.5">
        {/* Brand + Nav Switch (Analyzer | Blunder Lab) */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <Link href="/" className="flex items-center gap-2 min-w-0 group shrink-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-900 to-slate-700 text-white flex items-center justify-center shadow-tinted-dark shrink-0">
              <span className="text-lg leading-none select-none" aria-hidden>
                ♞
              </span>
            </div>
            <div className="min-w-0 hidden sm:block">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 leading-tight">
                Chessley
              </h1>
              <p className="text-[10px] text-slate-500 leading-tight truncate">
                Local-First Analyzer
              </p>
            </div>
          </Link>

          <nav
            aria-label="Primary sections"
            className="inline-flex items-center rounded-xl bg-slate-200/65 p-0.5 gap-0.5 shrink-0"
          >
            <Link
              href="/"
              aria-label="Analyzer"
              className={`inline-flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                activeRoute === "analyzer"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <LayoutGrid size={12} />
              <span className="hidden sm:inline">Analyzer</span>
            </Link>
            <Link
              href="/blunders"
              aria-label="Blunder Lab"
              className={`inline-flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                activeRoute === "blunders"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Flame size={12} className="text-rose-500" />
              <span className="hidden sm:inline">Blunder Lab</span>
              {unmasteredBlundersCount > 0 && (
                <span className="rounded-full bg-rose-600 text-white px-1.5 py-0.2 text-[9px] font-mono font-bold leading-tight">
                  {unmasteredBlundersCount}
                </span>
              )}
            </Link>
            <Link
              href="/guide"
              aria-label="Methodology and Guide"
              className={`hidden md:inline-flex items-center gap-1 rounded-lg px-2 sm:px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                activeRoute === "guide"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <BookOpen size={12} />
              <span>Guide</span>
            </Link>
          </nav>
        </div>

        {/* Center Status / Progress */}
        <div className="hidden xl:flex items-center gap-2">
          {isAnalyzing && analysisProgress && (
            <div className="flex items-center gap-2.5 rounded-full bg-blue-50/90 border border-blue-200 px-3 py-1 text-xs text-blue-800">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
              <span className="font-medium tabular-nums">
                Step {analysisProgress.pass ?? 1} of 2 · {analysisProgress.done}/
                {analysisProgress.total} (D{settings.reviewDepth})
              </span>
              <div className="w-16 h-1.5 rounded-full bg-blue-200 overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-[width] duration-200"
                  style={{
                    width: `${Math.round(
                      (analysisProgress.done / Math.max(1, analysisProgress.total)) * 100,
                    )}%`,
                  }}
                />
              </div>
              {onStopEngine && (
                <button
                  type="button"
                  onClick={onStopEngine}
                  className="text-blue-700 hover:text-red-600 font-semibold ml-1"
                  title="Stop Analysis"
                >
                  Stop
                </button>
              )}
            </div>
          )}

          {!isAnalyzing && loadedFromCache && (
            <div className="animate-badge-pop flex items-center gap-1.5 rounded-full bg-emerald-50/90 border border-emerald-200 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
              <DrawCheckIcon className="w-3 h-3" />
              <span>From Library (D{loadedAnalysisDepth ?? settings.reviewDepth})</span>
            </div>
          )}

          {!isOnline && (
            <div className="animate-badge-pop flex items-center gap-1.5 rounded-full bg-amber-50/90 border border-amber-200 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
              <WifiOff size={12} />
              <span>Offline Mode</span>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canInstallPwa && onInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="animate-badge-pop hidden md:inline-flex items-center gap-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1.5 text-xs font-semibold shadow-tinted-teal whitespace-nowrap transition active:scale-95"
              title="Install Chessley as an offline desktop/web app"
            >
              <DownloadCloud size={14} />
              <span>Install App</span>
            </button>
          )}

          <SoundFeelPopover prefs={prefs} onChangePrefs={onChangePrefs} />

          {/* Engine Status Pill + Settings Popover */}
          <div className="relative" ref={popRef}>
            <button
              type="button"
              onClick={() => setPopoverOpen((o) => !o)}
              className="glass-pill rounded-xl px-2 sm:px-2.5 py-1.5 flex items-center gap-1 sm:gap-1.5 text-xs hover:bg-white transition"
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isAnalyzing || engineStatus?.busy
                    ? "bg-blue-500 animate-pulse"
                    : "bg-emerald-500"
                }`}
              />
              <span className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                <span className="sm:hidden">SF19</span>
                <span className="hidden sm:inline">{shortVersion}</span>
              </span>
              <span className="hidden lg:inline text-slate-500">·</span>
              <span className="hidden lg:inline font-mono text-[11px] text-slate-600 whitespace-nowrap">
                {isNative
                  ? `${settings.threads}T · ${settings.hashMb}MB · D${settings.reviewDepth}`
                  : `Offline · D${Math.min(settings.reviewDepth, 14)}`}
              </span>
              <ChevronDown size={13} className="text-slate-500" />
            </button>

            {popoverOpen && (
              <div className="animate-origin-pop absolute right-0 mt-2 w-80 glass-panel-strong rounded-2xl p-4 z-50 text-xs space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <Cpu size={14} className="text-slate-600" />
                      <span>{engineStatus?.version || "Stockfish"}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{backendLabel}</div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      engineStatus?.running
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {engineStatus?.busy ? "Working" : engineStatus?.running ? "Idle" : "Sleeping"}
                  </span>
                </div>

                {engineStatus?.exePath && (
                  <div className="rounded-lg bg-slate-100/80 border border-slate-200/70 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 break-all">
                    {engineStatus.exePath}
                  </div>
                )}

                {engineStatus && (
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span className="truncate pr-2">{engineStatus.cpuModel}</span>
                    <span className="font-mono shrink-0">{engineStatus.logicalCores} logical</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between font-medium text-slate-700">
                    <span>Full Review Depth (2-Pass)</span>
                    <span className="font-mono text-slate-900">Depth {settings.reviewDepth}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([12, 16, 20] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onChangeSettings({ reviewDepth: d })}
                        className={`rounded-lg py-1.5 font-medium border transition ${
                          settings.reviewDepth === d
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {d === 12 ? "Fast 12" : d === 16 ? "Std 16" : "Deep 20"}
                      </button>
                    ))}
                  </div>
                </div>

                {isNative ? (
                  <>
                    <div className="space-y-1">
                      <div className="flex justify-between font-medium text-slate-700">
                        <span>CPU Threads (Thermal Cap)</span>
                        <span className="font-mono text-slate-900">
                          {settings.threads} / {engineStatus?.maxRecommendedThreads || 4}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={engineStatus?.maxRecommendedThreads || 4}
                        step={1}
                        value={Math.min(settings.threads, engineStatus?.maxRecommendedThreads || 4)}
                        onChange={(e) => onChangeSettings({ threads: Number(e.target.value) })}
                        className="w-full accent-slate-900 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>1 (coolest)</span>
                        <span>Default: 2T</span>
                        <span>{engineStatus?.maxRecommendedThreads || 4} (max)</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between font-medium text-slate-700">
                        <span>Hash Table</span>
                        <span className="font-mono text-slate-900">{settings.hashMb} MB</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[64, 128, 256].map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => onChangeSettings({ hashMb: h })}
                            className={`rounded-lg py-1 font-mono text-[11px] border transition ${
                              settings.hashMb === h
                                ? "bg-slate-900 text-white border-slate-900"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {h} MB
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl bg-teal-50/80 border border-teal-200/80 px-3 py-2 text-[11px] text-teal-800 leading-snug">
                    Running <strong>Stockfish 19 Lite</strong> in your browser (single-threaded
                    WebAssembly, cached offline). Run <code className="font-mono">launch-chessley.bat</code>{" "}
                    locally on Windows for multi-threaded native speed.
                  </div>
                )}

                {onStopEngine && (
                  <div className="pt-1 border-t border-slate-200/80 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onStopEngine();
                        setPopoverOpen(false);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 py-1.5 font-medium hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition"
                    >
                      <Square size={12} />
                      <span>Stop / Idle</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {hasGame && onAnalyzeCurrent && (
            <button
              type="button"
              onClick={onAnalyzeCurrent}
              disabled={isAnalyzing}
              className="btn-square-fill hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 bg-white/80 hover:bg-white text-slate-800 px-3 py-1.5 text-xs font-medium whitespace-nowrap transition active:scale-95 disabled:opacity-50"
              title="Run or re-run Stockfish Game Review"
            >
              <BlurIconSwap
                swapped={isAnalyzing}
                iconA={<Sparkles size={13} className="text-teal-600" />}
                iconB={<RefreshCw size={13} className="animate-spin text-blue-600" />}
              />
              <span>{isAnalyzing ? "Reviewing..." : "Re-Analyze"}</span>
            </button>
          )}

          {onOpenImport && (
            <MagneticButton
              type="button"
              strength={4}
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold shadow-tinted-dark whitespace-nowrap"
            >
              <Upload size={14} />
              <span className="sm:hidden">
                <LetterRoll text="Import" />
              </span>
              <span className="hidden sm:inline-flex">
                <LetterRoll text="Import Game" />
              </span>
            </MagneticButton>
          )}
        </div>
      </div>
    </header>
  );
}
