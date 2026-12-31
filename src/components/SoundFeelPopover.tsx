"use client";

import React, { useState, useRef, useEffect } from "react";
import { Volume2, VolumeX, SlidersHorizontal } from "lucide-react";
import type { BoardTheme, SoundPack, UserPreferences } from "@/lib/preferences/userPrefs";
import { SquashToggle } from "@/components/MicroInteractions";
import { unlockAudio, playMoveSound } from "@/lib/audio/soundEngine";

interface SoundFeelPopoverProps {
  prefs: UserPreferences;
  onChangePrefs: (patch: Partial<UserPreferences>) => void;
}

export function SoundFeelPopover({ prefs, onChangePrefs }: SoundFeelPopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const effectiveMuted = prefs.muted || prefs.soundPack === "off";

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          unlockAudio();
          setOpen((o) => !o);
        }}
        className="glass-pill rounded-xl px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:bg-white transition"
        title="Sound & Feel settings"
        aria-label="Sound and Feel settings"
      >
        {effectiveMuted ? (
          <VolumeX size={14} className="text-slate-400" />
        ) : (
          <Volume2 size={14} className="text-teal-600" />
        )}
        <SlidersHorizontal size={12} className="hidden sm:inline text-slate-400" />
      </button>

      {open && (
        <div className="animate-origin-pop absolute right-0 mt-2 w-72 glass-panel-strong rounded-2xl p-4 z-50 text-xs space-y-3.5">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">Sound &amp; Feel</span>
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                onChangePrefs({ muted: !prefs.muted });
              }}
              className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold border transition ${
                prefs.muted
                  ? "bg-red-50 text-red-700 border-red-200"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
              }`}
            >
              {prefs.muted ? "Muted" : "Audio On"}
            </button>
          </div>

          {/* Sound Pack */}
          <div className="space-y-1">
            <span className="font-medium text-slate-700 block">Sound Pack</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "wood", label: "Classic Wood" },
                  { id: "glass", label: "Liquid Glass" },
                  { id: "off", label: "Off" },
                ] as Array<{ id: SoundPack; label: string }>
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    unlockAudio();
                    onChangePrefs({ soundPack: p.id, muted: p.id === "off" ? prefs.muted : false });
                    if (p.id !== "off") {
                      playMoveSound({}, p.id, prefs.volume, false);
                    }
                  }}
                  className={`rounded-lg py-1.5 px-1 text-[10px] font-semibold border transition ${
                    prefs.soundPack === p.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Volume Slider */}
          <div className="space-y-1">
            <div className="flex justify-between font-medium text-slate-700">
              <span>Volume</span>
              <span className="font-mono text-slate-900">{Math.round(prefs.volume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={prefs.volume}
              onChange={(e) => {
                unlockAudio();
                onChangePrefs({ volume: Number(e.target.value), muted: false });
              }}
              className="w-full accent-slate-900 cursor-pointer"
            />
          </div>

          {/* Board Surface Theme (Radial Ink Wipe) */}
          <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
            <span className="font-medium text-slate-700 block">Board Surface</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "slate", label: "Slate Glass", light: "#f1f4f8", dark: "#8ca3b7" },
                  { id: "tournament", label: "Tournament", light: "#eeeed2", dark: "#769656" },
                  { id: "walnut", label: "Walnut", light: "#f0d9b5", dark: "#b58863" },
                ] as Array<{ id: BoardTheme; label: string; light: string; dark: string }>
              ).map((t) => {
                const active = prefs.boardTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = `${Math.round(rect.left + rect.width / 2)}px`;
                      const y = `${Math.round(rect.top + rect.height / 2)}px`;
                      const doc = document as Document & {
                        startViewTransition?: (cb: () => void) => void;
                      };
                      const applyTheme = () => {
                        document.documentElement.dataset.boardTheme = t.id;
                        onChangePrefs({ boardTheme: t.id });
                      };
                      if (
                        typeof doc.startViewTransition === "function" &&
                        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
                      ) {
                        document.documentElement.style.setProperty("--wipe-x", x);
                        document.documentElement.style.setProperty("--wipe-y", y);
                        doc.startViewTransition(applyTheme);
                      } else {
                        applyTheme();
                      }
                    }}
                    className={`rounded-lg py-1.5 px-1 text-[10px] font-semibold border flex items-center justify-center gap-1 whitespace-nowrap transition ${
                      active
                        ? "bg-slate-900 text-white border-slate-900 ring-1 ring-slate-900/20"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs border border-black/15 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${t.light} 50%, ${t.dark} 50%)`,
                      }}
                    />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Animations & Voice Dictation */}
          <div className="space-y-2 pt-1 border-t border-slate-200/80">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Board Animations &amp; FX</span>
              <SquashToggle
                checked={prefs.animationsEnabled}
                onChange={() => onChangePrefs({ animationsEnabled: !prefs.animationsEnabled })}
                ariaLabel="Toggle board animations"
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">Coach Voice Dictation</span>
              <SquashToggle
                checked={prefs.voiceDictation}
                onChange={() => onChangePrefs({ voiceDictation: !prefs.voiceDictation })}
                ariaLabel="Toggle voice dictation"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
