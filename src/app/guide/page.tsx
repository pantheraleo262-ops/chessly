import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookOpen, Cpu, Flame, ShieldCheck, Sparkles, Target } from "lucide-react";
import { CLASSIFICATION_META, CLASSIFICATION_ORDER } from "@/lib/analysis/types";

export const metadata: Metadata = {
  title: "Methodology & Guide",
  description:
    "How Chessley calculates Win% accuracy, all 11 Classification V2 badges, adaptive two-pass Stockfish 19 deepening, and Blunder Lab drills locally and offline.",
  alternates: {
    canonical: "/guide",
  },
  openGraph: {
    title: "Methodology & Guide | Chessley",
    description:
      "Technical documentation for Chessley's Win% accuracy model, Classification V2, Stockfish 19 thermal guardrails, and offline IndexedDB architecture.",
    url: "/guide",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Chessley Methodology & Guide" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Methodology & Guide · Chessley",
    description:
      "How Chessley calculates Win% accuracy, Classification V2 badges, and two-pass Stockfish 19 reviews.",
    images: ["/opengraph-image"],
  },
};

export default function GuidePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 h-14 px-3 sm:px-5 flex items-center">
        <div className="max-w-[1120px] w-full mx-auto glass-panel rounded-2xl px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-900 to-slate-700 text-white flex items-center justify-center shadow-tinted-dark shrink-0">
              <span className="text-lg leading-none select-none" aria-hidden>
                ♞
              </span>
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-slate-900 block leading-tight">
                Chessley
              </span>
              <span className="text-[10px] text-slate-500 block leading-tight">
                Methodology &amp; Guide
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/blunders"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/80 hover:bg-white text-slate-700 px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition"
            >
              <Flame size={13} className="text-rose-500" />
              <span>Blunder Lab</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold shadow-tinted-dark whitespace-nowrap transition"
            >
              <ArrowLeft size={13} />
              <span>Open Analyzer</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-3 sm:px-5 py-6 space-y-6">
        <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 px-3 py-1 text-xs font-semibold">
            <BookOpen size={13} />
            <span>Open Methodology · Stockfish 19 Engine</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
            How Chessley Grades Your Chess Games
          </h1>
          <p className="max-w-[65ch] text-sm text-slate-700 leading-relaxed">
            Chessley is an open-source, MIT-licensed game analyzer built around transparent math and
            zero-subscription engine analysis. Every move is scored directly in your browser or local
            Stockfish 19 worker, with zero third-party telemetry or paywalls.
          </p>
        </section>

        <section className="grid md:grid-cols-3 gap-4">
          <article className="glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Cpu size={16} className="text-blue-600" />
              <h2>Adaptive Two-Pass Engine</h2>
            </div>
            <p className="max-w-[65ch] text-xs text-slate-700 leading-relaxed">
              Pass 1 scans the game quickly at your chosen base depth (`D12` / `D16` / `D20`,{" "}
              <code className="font-mono">MultiPV = 2</code>). Pass 2 automatically deepens up to 12
              highest-impact turning points by <code className="font-mono">+3</code> plies with{" "}
              <code className="font-mono">MultiPV = 3</code> to catch hidden forced mates and true
              sacrifices.
            </p>
          </article>

          <article className="glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Target size={16} className="text-teal-600" />
              <h2>Win% &amp; Phase Consistency</h2>
            </div>
            <p className="max-w-[65ch] text-xs text-slate-700 leading-relaxed">
              Centipawns and mate distances convert to Expected Points via a logistic Win Probability
              curve. Overall accuracy and Opening / Middlegame / Endgame ratings share the same
              volatility-weighted basis so overall accuracy always sits cleanly within its phase bounds.
            </p>
          </article>

          <article className="glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck size={16} className="text-emerald-600" />
              <h2>Thermal &amp; Privacy Guardrails</h2>
            </div>
            <p className="max-w-[65ch] text-xs text-slate-700 leading-relaxed">
              Local Windows analysis defaults to <code className="font-mono">2</code> threads and{" "}
              <code className="font-mono">128 MB</code> hash, and sends immediate UCI{" "}
              <code className="font-mono">stop</code> on navigation or tab close. Saved games,
              personal notes, and Blunder Lab mastery stay inside your browser&apos;s IndexedDB.
            </p>
          </article>
        </section>

        <section className="glass-panel rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-teal-600" />
            <h2 className="text-lg font-bold text-slate-900">All 11 Classification V2 Badges</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {CLASSIFICATION_ORDER.map((key) => {
              const meta = CLASSIFICATION_META[key];
              return (
                <div
                  key={key}
                  className={`rounded-xl border p-3 space-y-1 ${meta.bgClass} ${meta.borderClass}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-extrabold text-white shrink-0"
                      style={{ backgroundColor: meta.badgeBg }}
                    >
                      {meta.symbol}
                    </span>
                    <span className={`text-xs font-bold ${meta.textClass}`}>{meta.label}</span>
                  </div>
                  <p className="text-[11px] text-slate-700 leading-snug">{meta.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="glass-panel rounded-3xl p-6 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">Frequently Asked Questions</h2>
          <div className="grid md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
            <div className="space-y-1">
              <h3 className="font-bold text-slate-900">Does Chessley work completely offline?</h3>
              <p className="max-w-[65ch]">
                Yes. Once loaded (or installed as a PWA / launched via{" "}
                <code className="font-mono">launch-chessley.bat</code>), Chessley caches the app
                shell, SVG chess pieces, 3,865+ ECO openings, and Stockfish 19 Lite WASM locally.
              </p>
            </div>
            <div className="space-y-1">
              <h3 className="font-bold text-slate-900">
                Why do forced-mate blunders override Tricky or Excellent?
              </h3>
              <p className="max-w-[65ch]">
                Chessley enforces a strict mate-awareness guardrail: any move allowing a new forced
                mate against you is immediately classified as Blunder (`??`) with an accuracy penalty
                scaled by mate distance.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
