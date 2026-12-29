#!/usr/bin/env node
/**
 * Local Stockfish detection and installer for Windows (with cross-platform fallback).
 * Downloads the latest official Stockfish release (SF 19 universal binary) into ./bin/stockfish/
 * if no existing binary is found on the system.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn, execSync } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const ROOT = process.cwd();
const BIN_DIR = path.join(ROOT, "bin", "stockfish");
const META_PATH = path.join(BIN_DIR, "meta.json");
const IS_WIN = process.platform === "win32";

function findExeInDir(dir, maxDepth = 4) {
  if (!dir || !fs.existsSync(dir)) return null;
  const results = [];
  function walk(cur, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        const isMatch = IS_WIN
          ? lower.includes("stockfish") && lower.endsWith(".exe")
          : lower.includes("stockfish") && !lower.endsWith(".zip") && !lower.endsWith(".json");
        if (isMatch) results.push(full);
      }
    }
  }
  walk(dir, 0);
  // Prefer universal or avx2 or shortest name
  results.sort((a, b) => {
    const score = (p) => {
      const l = path.basename(p).toLowerCase();
      if (l.includes("universal")) return 0;
      if (l.includes("avx2")) return 1;
      if (l.includes("sse41")) return 2;
      return 3;
    };
    return score(a) - score(b) || a.length - b.length;
  });
  return results[0] || null;
}

function smokeTest(exePath) {
  return new Promise((resolve) => {
    let output = "";
    let settled = false;
    let proc;
    const finish = (ok, info = {}) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        proc?.kill("SIGTERM");
      } catch {
        // ignore
      }
      resolve({ ok, ...info });
    };

    const timer = setTimeout(() => finish(false, { error: "Smoke test timed out" }), 10000);

    try {
      proc = spawn(exePath, [], {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      finish(false, { error: err.message });
      return;
    }

    proc.on("error", (err) => finish(false, { error: err.message }));
    proc.stdout.on("data", (chunk) => {
      output += chunk.toString("utf8");
      if (output.includes("readyok")) {
        const match = output.match(/id name (.+)/);
        const version = match ? match[1].trim() : "Stockfish";
        try {
          proc.stdin.write("quit\n");
        } catch {
          // ignore
        }
        finish(true, { version });
      }
    });

    try {
      proc.stdin.write("uci\nisready\n");
    } catch (err) {
      finish(false, { error: err.message });
    }
  });
}

function detectSystemStockfish() {
  // 1. Explicit env var
  if (process.env.STOCKFISH_PATH && fs.existsSync(process.env.STOCKFISH_PATH)) {
    return { path: process.env.STOCKFISH_PATH, source: "env" };
  }
  // 2. Local ./bin/stockfish
  const local = findExeInDir(BIN_DIR, 4);
  if (local) return { path: local, source: "local-bin" };
  // 3. System PATH
  try {
    const cmd = IS_WIN ? "where.exe stockfish" : "which stockfish";
    const found = execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find((s) => s && fs.existsSync(s));
    if (found) return { path: found, source: "path" };
  } catch {
    // not in PATH
  }
  // 4. Common Windows folders
  if (IS_WIN) {
    const dirs = [
      path.join(os.homedir(), "Downloads"),
      path.join(os.homedir(), "Desktop"),
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
      "C:\\tools",
      "C:\\stockfish",
    ].filter(Boolean);
    for (const d of dirs) {
      const exe = findExeInDir(d, 2);
      if (exe) return { path: exe, source: "system-dir" };
    }
  }
  return null;
}

async function pickDownloadAsset() {
  const headers = {
    "User-Agent": "ChessleyAnalyzer/1.0 (local-setup)",
    Accept: "application/vnd.github+json",
  };
  let release;
  const res = await fetch("https://api.github.com/repos/official-stockfish/Stockfish/releases/latest", { headers });
  if (!res.ok) {
    throw new Error(`GitHub releases API returned ${res.status}`);
  }
  release = await res.json();
  const assets = release.assets || [];

  const candidates = IS_WIN
    ? [
        /windows-x86-64-universal\.zip$/i,
        /windows-x86-64-avx2\.zip$/i,
        /windows-x86-64-sse41-popcnt\.zip$/i,
        /windows-x86-64\.zip$/i,
      ]
    : process.platform === "darwin"
      ? [/macos-m1-apple-silicon\.tar$/i, /macos-x86-64-avx2\.tar$/i, /macos-.*universal/i]
      : [/ubuntu-x86-64-avx2\.tar$/i, /linux-x86-64-universal/i, /ubuntu-x86-64\.tar$/i];

  for (const re of candidates) {
    const match = assets.find((a) => re.test(a.name));
    if (match) return { release, asset: match };
  }
  throw new Error(`No compatible Stockfish asset found in release ${release.tag_name}`);
}

async function downloadAndInstall() {
  fs.mkdirSync(BIN_DIR, { recursive: true });
  console.log("[stockfish] Checking latest official Stockfish release...");
  const { release, asset } = await pickDownloadAsset();
  console.log(`[stockfish] Found ${release.tag_name}: ${asset.name} (${Math.round(asset.size / 1024 / 1024)} MB)`);

  const archivePath = path.join(BIN_DIR, asset.name);
  const res = await fetch(asset.browser_download_url, {
    headers: { "User-Agent": "ChessleyAnalyzer/1.0 (local-setup)" },
  });
  if (!res.ok || !res.body) {
    throw new Error(`Download failed with HTTP ${res.status}`);
  }

  let downloaded = 0;
  let lastLoggedPct = -10;
  const total = asset.size || 0;
  const nodeStream = Readable.fromWeb(res.body);
  nodeStream.on("data", (chunk) => {
    downloaded += chunk.length;
    if (total > 0) {
      const pct = Math.floor((downloaded / total) * 100);
      if (pct >= lastLoggedPct + 10) {
        lastLoggedPct = pct;
        console.log(`[stockfish] Downloading... ${pct}% (${Math.round(downloaded / 1024 / 1024)}/${Math.round(total / 1024 / 1024)} MB)`);
      }
    }
  });

  await pipeline(nodeStream, fs.createWriteStream(archivePath));
  console.log("[stockfish] Extracting archive...");

  if (IS_WIN && archivePath.endsWith(".zip")) {
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${BIN_DIR.replace(/'/g, "''")}' -Force"`,
      { stdio: "inherit" },
    );
  } else {
    execSync(`tar -xf "${archivePath}" -C "${BIN_DIR}"`, { stdio: "inherit" });
  }

  try {
    fs.unlinkSync(archivePath);
  } catch {
    // ignore cleanup error
  }

  const exePath = findExeInDir(BIN_DIR, 4);
  if (!exePath) {
    throw new Error("Stockfish executable not found after extraction");
  }
  if (!IS_WIN) {
    fs.chmodSync(exePath, 0o755);
  }

  console.log(`[stockfish] Verifying binary: ${exePath}`);
  const test = await smokeTest(exePath);
  if (!test.ok) {
    throw new Error(`Stockfish smoke test failed: ${test.error}`);
  }

  const stat = fs.statSync(exePath);
  const meta = {
    version: test.version,
    tag: release.tag_name,
    asset: asset.name,
    exePath,
    source: "auto-download",
    sizeBytes: stat.size,
    installedAt: new Date().toISOString(),
  };
  fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2));
  console.log(`[stockfish] Ready: ${meta.version} at ${meta.exePath}`);
  return meta;
}

async function main() {
  const existing = detectSystemStockfish();
  if (existing && !process.argv.includes("--force")) {
    console.log(`[stockfish] Found existing binary (${existing.source}): ${existing.path}`);
    const test = await smokeTest(existing.path);
    if (test.ok) {
      fs.mkdirSync(BIN_DIR, { recursive: true });
      const stat = fs.statSync(existing.path);
      const meta = {
        version: test.version,
        tag: null,
        asset: path.basename(existing.path),
        exePath: existing.path,
        source: existing.source,
        sizeBytes: stat.size,
        installedAt: new Date().toISOString(),
      };
      fs.writeFileSync(META_PATH, JSON.stringify(meta, null, 2));
      console.log(`[stockfish] Verified: ${meta.version}`);
      return;
    }
    console.log(`[stockfish] Existing binary failed smoke test (${test.error}), downloading fresh copy...`);
  }
  await downloadAndInstall();
}

main().catch((err) => {
  console.error(`[stockfish] Setup failed: ${err.message}`);
  process.exit(1);
});
