// Herbarium screenshot capture (DP-UI-DASHBOARD §5.3, WU-DASH-09 steps 2 and 6).
//
// Signs the audit account in through the product's own flow, opens each route
// with the session cookie, waits for [data-settled="true"], then photographs it.
//
// Modes:
//   round  --route /dashboard --round NN            -> ours-round-NN-fold.png (1440x900 viewport),
//                                                     ours-round-NN-full.png (1440 full page),
//                                                     ours-round-NN-m.png (390 full page), light theme.
//   page   --route <route> --tag <name> --size WxH [--full]
//                                                     -> <tag>.png (viewport) or <tag>-full.png.
//   matrix --routes <list> --tagprefix <p>          -> <p>-<routeid>-<w>-<theme>.png for every
//                                                     route x (light,dark) x (1440x900,390x844).
//
// Common flags: --url, --signin <address|@file>, --out <dir>, --wait <ms, default 1200>.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

function flag(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

const REPO = process.cwd();
const BASE = (flag("url") || "http://localhost:4114").replace(/\/$/, "");
const OUT = path.resolve(REPO, flag("out") || "products/herbarium/design_documents/dashboard-review");
const MODE = flag("mode", "round");
const WAIT = Number(flag("wait", "1200"));
const PROFILE = flag("profile", null);
let signin = flag("signin") || "";
if (signin.startsWith("@")) signin = fs.readFileSync(path.resolve(REPO, signin.slice(1)), "utf8").trim();

function cookieFor(address) {
  const out = execFileSync(`pnpm product signin --url ${BASE} --email ${address}`, { encoding: "utf8", timeout: 120000, shell: true });
  const line = out.split("\n").map((l) => l.trim()).find((l) => l.startsWith("fpl_sid="));
  if (!line) throw new Error("capture-screens: signin printed no fpl_sid cookie");
  return line.slice("fpl_sid=".length);
}

async function shoot(page, file, fullPage) {
  // Dashboard routes signal [data-settled="true"]; functional pages (capture form)
  // carry no such signal, so an unsettled page is shot after the wait, loudly noted.
  try {
    await page.waitForSelector('[data-settled="true"]', { timeout: 20000 });
  } catch {
    console.log(`capture-screens: note ${page.url()} never settled; shooting anyway after the wait`);
  }
  await page.waitForTimeout(WAIT);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage });
  const size = fs.statSync(file).size;
  if (size < 1000) throw new Error(`capture-screens: ${file} is empty`);
  console.log(`capture-screens: ${path.relative(REPO, file)} (${size} bytes)`);
}

const sid = cookieFor(signin);
// A persistent profile reuses the seeded device database (records, packs and
// readiness live in IndexedDB). Without it every run starts device-empty.
const browser = PROFILE ? null : await chromium.launch();
async function newContext(overrides = {}) {
  if (PROFILE) {
    return await chromium.launchPersistentContext(PROFILE, { viewport: { width: 1440, height: 900 }, ...overrides });
  }
  return await browser.newContext(overrides);
}
let failed = 0;
try {
  if (MODE === "round") {
    const tag = `ours-round-${String(flag("round", "01")).padStart(2, "0")}`;
    const route = flag("route", "/dashboard");
    const ctx = await newContext();
    await ctx.addCookies([{ name: "fpl_sid", value: sid, domain: new URL(BASE).hostname, path: "/" }]);
    const page = await ctx.newPage();
    await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await shoot(page, path.join(OUT, `${tag}-fold.png`), false);
    await shoot(page, path.join(OUT, `${tag}-full.png`), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await shoot(page, path.join(OUT, `${tag}-m.png`), true);
    await ctx.close();
  } else if (MODE === "page") {
    const route = flag("route", "/dashboard");
    const [w, h] = String(flag("size", "1440x900")).split("x").map(Number);
    const full = flag("full", "false") === "true";
    const ctx = await newContext({ viewport: { width: w, height: h } });
    await ctx.addCookies([{ name: "fpl_sid", value: sid, domain: new URL(BASE).hostname, path: "/" }]);
    const page = await ctx.newPage();
    await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    await shoot(page, path.join(OUT, `${flag("tag", "shot")}${full ? "-full" : ""}.png`), full);
    await ctx.close();
  } else if (MODE === "matrix") {
    const routes = String(flag("routes", "/dashboard")).split(/[,\s]+/).filter(Boolean);
    const prefix = flag("tagprefix", "dashboard");
    for (const route of routes) {
      for (const theme of ["light", "dark"]) {
        for (const size of ["1440x900", "390x844"]) {
          const [w, h] = size.split("x").map(Number);
          const id = route === "/dashboard" ? "home" : route.split("/").pop();
          const ctx = await newContext({ viewport: { width: w, height: h } });
          await ctx.addCookies([{ name: "fpl_sid", value: sid, domain: new URL(BASE).hostname, path: "/" }]);
          const page = await ctx.newPage();
          try {
            await page.goto(BASE + route, { waitUntil: "domcontentloaded" });
            await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
            await shoot(page, path.join(OUT, `${prefix}-${id}-${w}-${theme}.png`), true);
          } catch (e) {
            console.log(`capture-screens: RED ${route} ${theme} ${w}: ${e.message}`);
            failed++;
          }
          await ctx.close();
        }
      }
    }
  } else {
    throw new Error(`capture-screens: unknown --mode ${MODE}`);
  }
} finally {
  if (browser) await browser.close();
}
if (failed) process.exit(1);
console.log("capture-screens: done");
