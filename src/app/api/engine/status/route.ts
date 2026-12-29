import { NextResponse, connection } from "next/server";
import { getStockfishManager } from "@/lib/engine/stockfishManager";

export async function GET() {
  await connection();
  try {
    const status = getStockfishManager().getStatus();
    return NextResponse.json(status, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    // Cloud/serverless safe fallback: cleanly instruct client to use bundled WASM
    return NextResponse.json(
      {
        available: false,
        backend: "wasm",
        version: "Stockfish 19 Lite (WASM)",
        exePath: null,
        source: "browser-wasm",
        cpuModel: "Browser WebAssembly",
        logicalCores: 1,
        physicalCoresHint: 1,
        defaultThreads: 1,
        maxRecommendedThreads: 1,
        defaultHashMb: 64,
        running: false,
        busy: false,
        activeJob: null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
