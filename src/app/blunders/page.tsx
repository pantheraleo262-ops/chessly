import type { Metadata } from "next";
import { BlunderLabWorkspace } from "@/components/BlunderLabWorkspace";

export const metadata: Metadata = {
  title: "Blunder Lab",
  description:
    "Diagnose recurring chess mistakes by phase and tactical motif, compare refutations, and fix blunders interactively with Stockfish.",
  alternates: {
    canonical: "/blunders",
  },
  openGraph: {
    title: "Blunder Lab · Chessley",
    description:
      "Diagnose recurring chess mistakes by phase and tactical motif, compare refutations, and fix blunders interactively with Stockfish.",
    url: "/blunders",
  },
  twitter: {
    card: "summary_large_image",
    title: "Blunder Lab · Chessley",
    description:
      "Interactive Stockfish blunder retry studio with phase & tactical motif diagnostics.",
  },
};

export default function BlundersPage() {
  return <BlunderLabWorkspace />;
}
