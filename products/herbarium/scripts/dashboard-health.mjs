// products/herbarium/scripts/dashboard-health.mjs — WU-DASH-01 health gate (DP-UI-DASHBOARD).
//
// Opens /dashboard as the audit account (address from
// products/herbarium/design_documents/dashboard-review/audit-account.txt,
// fresh signin through the real flow for its cookie) and asserts the page is
// not the login screen. Exits 0 on health, 1 otherwise.
//
// Usage: node products/herbarium/scripts/dashboard-health.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const REPO = process.cwd();
const BASE = "http://localhost:4114";
const ACCOUNT_FILE = path.join(REPO, "products", "herbarium", "design_documents", "dashboard-review", "audit-account.txt");

const address = fs.existsSync(ACCOUNT_FILE) ? fs.readFileSync(ACCOUNT_FILE, "utf8").trim() : "";
if (address === "") {
  console.error("dashboard-health: no audit account file; run prepare-audit-account.mjs first");
  process.exit(1);
}

const out = execFileSync(`pnpm product signin --url ${BASE} --email ${address}`, {
  encoding: "utf8",
  timeout: 120000,
  shell: true,
});
const cookieLine = out.split("\n").map((l) => l.trim()).find((l) => l.startsWith("fpl_sid="));
if (!cookieLine) {
  console.error("dashboard-health: signin printed no fpl_sid cookie");
  process.exit(1);
}
const sid = cookieLine.slice("fpl_sid=".length);
console.log(`dashboard-health: signed in as ${address}`);

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  await context.addCookies([{ name: "fpl_sid", value: sid, domain: "localhost", path: "/" }]);
  const page = await context.newPage();
  await page.goto(`${BASE}/dashboard`);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(1500);
  const body = await page.locator("main").first().innerText().catch(() => "");
  const url = page.url();
  console.log(`dashboard-health: url=${url}`);
  console.log(`dashboard-health: body=${body.replace(/\s+/g, " ").slice(0, 300)}`);
  if (/sign in|log in/i.test(body) && /login|signin/.test(url)) {
    console.error("dashboard-health: RED — dashboard shows the login screen");
    process.exit(1);
  }
  if (body.trim() === "") {
    console.error("dashboard-health: RED — dashboard body is empty");
    process.exit(1);
  }
  console.log("dashboard-health: OK — dashboard renders past the login screen");
} finally {
  await browser.close();
}
