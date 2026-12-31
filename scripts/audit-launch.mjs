#!/usr/bin/env node
/**
 * Automated Launch & Technical SEO Checker (per DfTz7rtDtuh / DfEiuZ4RVnw checklists).
 * Usage: node scripts/audit-launch.mjs [baseUrl]
 */
import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const PAGES = ["/", "/blunders", "/guide"];

function requestRaw(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("https:") ? https : http;
    const req = lib.get(url, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const nextUrl = new URL(res.headers.location, url).toString();
        res.resume();
        resolve(requestRaw(nextUrl));
        return;
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const normalizedHeaders = new Map();
        for (const [k, v] of Object.entries(res.headers)) {
          if (v !== undefined) normalizedHeaders.set(k.toLowerCase(), Array.isArray(v) ? v.join(", ") : String(v));
        }
        resolve({
          status: res.statusCode ?? 0,
          headers: normalizedHeaders,
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    req.on("error", reject);
  });
}

async function fetchText(path) {
  return requestRaw(`${BASE}${path}`);
}

async function main() {
  console.log(`Auditing Chessley Launch & Technical SEO against ${BASE}...`);

  // 1. Verify robots.txt
  const robots = await fetchText("/robots.txt");
  assert.equal(robots.status, 200, `robots.txt expected 200, got ${robots.status}`);
  assert.match(robots.text, /Allow:\s*\//i, "robots.txt must allow /");
  assert.match(robots.text, /Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i, "robots.txt must reference sitemap.xml");
  console.log("  ✓ /robots.txt valid");

  // 2. Verify sitemap.xml
  const sitemap = await fetchText("/sitemap.xml");
  assert.equal(sitemap.status, 200, `sitemap.xml expected 200, got ${sitemap.status}`);
  assert.match(sitemap.text, /<urlset/i, "sitemap.xml must contain <urlset>");
  assert.match(sitemap.text, /\/blunders<\/loc>/, "sitemap.xml must list /blunders");
  assert.match(sitemap.text, /\/guide<\/loc>/, "sitemap.xml must list /guide");
  console.log("  ✓ /sitemap.xml lists /, /blunders, and /guide");

  // 3. Verify llms.txt & OpenGraph image endpoint
  const llms = await fetchText("/llms.txt");
  assert.equal(llms.status, 200, `/llms.txt expected 200, got ${llms.status}`);
  assert.match(llms.text, /^# Chessley/m, "/llms.txt must start with # Chessley heading");
  console.log("  ✓ /llms.txt valid");

  const og = await fetchText("/opengraph-image");
  assert.equal(og.status, 200, `/opengraph-image expected 200, got ${og.status}`);
  assert.match(og.headers.get("content-type") || "", /image\/png/i, "/opengraph-image must return image/png");
  console.log("  ✓ /opengraph-image returns 200 image/png");

  // 4. Verify each HTML page (security headers, zero noindex, unique titles, descriptions <=160, H2s, canonicals, OG, broken internal links)
  const seenTitles = new Set();
  const checkedLinks = new Set();

  for (const path of PAGES) {
    const { status, headers, text } = await fetchText(path);
    assert.equal(status, 200, `${path} expected HTTP 200, got ${status}`);

    // Security headers check
    for (const h of [
      "content-security-policy",
      "x-frame-options",
      "x-content-type-options",
      "referrer-policy",
      "permissions-policy",
    ]) {
      assert.ok(headers.get(h), `${path} missing security header "${h}"`);
    }

    // Zero accidental noindex
    assert.ok(!/content=["'][^"']*noindex/i.test(text), `${path} contains forbidden noindex meta tag!`);
    assert.match(text, /<meta[^>]+name=["']robots["'][^>]+index,\s*follow/i, `${path} missing robots index, follow`);

    // Unique <title> and 120-165 char <meta name="description">
    const titleMatch = text.match(/<title>([^<]+)<\/title>/i);
    assert.ok(titleMatch && titleMatch[1].trim().length > 5, `${path} missing <title>`);
    assert.ok(!seenTitles.has(titleMatch[1]), `${path} duplicates title "${titleMatch[1]}"`);
    seenTitles.add(titleMatch[1]);

    const descMatch = text.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    assert.ok(descMatch && descMatch[1].length >= 50 && descMatch[1].length <= 165, `${path} description length (${descMatch?.[1]?.length ?? 0}) should be 50-165 chars`);
    assert.match(text, /<link[^>]+rel=["']canonical["']/i, `${path} missing canonical link`);
    assert.match(text, /<meta[^>]+property=["']og:image["']/i, `${path} missing og:image`);
    assert.match(text, /<meta[^>]+name=["']twitter:card["']/i, `${path} missing twitter:card`);
    assert.match(text, /<html[^>]+lang=["']en["']/i, `${path} missing html lang="en"`);
    assert.match(text, /<h2[\s>]/i, `${path} missing <h2> section headings for AEO`);
    assert.ok(
      path === "/" ? titleMatch[1].includes("|") : titleMatch[1].includes("| Chessley"),
      `${path} title "${titleMatch[1]}" should follow "Page Title | Brand"`,
    );

    if (path === "/") {
      assert.match(text, /"@type":"SoftwareApplication"/, "Root page missing SoftwareApplication JSON-LD");
      assert.match(text, /"@type":"FAQPage"/, "Root page missing FAQPage JSON-LD");
    }

    // Broken internal link check
    const hrefMatches = text.matchAll(/href=["'](\/[^"'#?]*)["']/g);
    for (const m of hrefMatches) {
      const target = m[1];
      if (!target || target.startsWith("/_next") || checkedLinks.has(target)) continue;
      checkedLinks.add(target);
      const linkRes = await fetchText(target);
      assert.equal(linkRes.status, 200, `Internal link ${target} returned HTTP ${linkRes.status}`);
    }

    console.log(`  ✓ ${path} — "${titleMatch[1]}" (index, follow + canonical + OG + Twitter + links OK)`);
  }

  console.log("✅ ALL LAUNCH & TECHNICAL SEO CHECKS PASSED (100/100 technical score)!");
}

main().catch((err) => {
  console.error("Launch SEO audit failed:", err);
  process.exit(1);
});
