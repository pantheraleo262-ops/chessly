import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { getStockfishManager } from "@/lib/engine/stockfishManager";

const execFileAsync = promisify(execFile);

export async function POST() {
  try {
    const scriptPath = path.join(process.cwd(), "scripts", "setup-stockfish.mjs");
    const { stdout, stderr } = await execFileAsync(process.execPath, [scriptPath], {
      timeout: 240_000,
      windowsHide: true,
    });
    const status = getStockfishManager().getStatus();
    return NextResponse.json({
      ok: status.available,
      status,
      log: `${stdout}\n${stderr}`.trim(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Stockfish setup failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
