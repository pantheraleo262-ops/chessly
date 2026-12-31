import type { Metadata } from "next";
import { BlunderLabWorkspace } from "@/components/BlunderLabWorkspace";

export const metadata: Metadata = {
  title: "Blunder Lab",
  description:
    "Diagnose recurring chess mistakes by phase and tactical motif, compare refutations, and fix blunders interactively with Stockfish.",
};

export default function BlundersPage() {
  return <BlunderLabWorkspace />;
}
