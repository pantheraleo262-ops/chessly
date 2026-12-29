import { NextResponse } from "next/server";
import { getStockfishManager } from "@/lib/engine/stockfishManager";

export async function POST(req: Request) {
  try {
    let kill = false;
    let label: string | undefined;
    try {
      const body = (await req.json()) as { kill?: boolean; label?: string };
      kill = Boolean(body?.kill);
      label = body?.label;
    } catch {
      // sendBeacon may send empty or text payload
    }
    const mgr = getStockfishManager();
    if (kill) {
      mgr.killProcess();
    } else {
      mgr.stopCurrent(label);
    }
    return NextResponse.json({ ok: true, status: mgr.getStatus() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to stop engine";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
