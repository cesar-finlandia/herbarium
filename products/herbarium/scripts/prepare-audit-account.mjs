// products/herbarium/scripts/prepare-audit-account.mjs — §5.3/§3.6 audit-account seeding (DP-UI-DASHBOARD WU-DASH-01).
//
// Signs one account up through the real signin flow, performs the product's
// own calls so the account holds real records across the primary routes, and
// writes the address to products/herbarium/design_documents/dashboard-review/audit-account.txt.
//
// Base URL note: http://localhost:4114 (not 127.0.0.1:4114). The login
// package's development surfaces register only localhost development hosts
// (packages/login/src/env.ts developmentSurfaces); POST /v1/login/email/start
// through the app proxy answers 421 host_not_allowed for 127.0.0.1:4114.
// Same real flow, same first-party cookie; used by every lane script.
//
// Flow (§3.6 as amended): ready (download first key pack) -> capture 5
// specimens, the fifth sensitive, one catalog plant photo each (1-2 are
// lookalikes) -> results: confirm three, resolve the fourth's tie with the
// cloud verdict path when the banner shows one -> records (5 rows) -> outing
// (save sheet with the confirmed names) -> circle (invite one member) ->
// lanes (read runs).
//
// Usage: node products/herbarium/scripts/prepare-audit-account.mjs [--email <address>]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const REPO = process.cwd();
const BASE = "http://localhost:4114";
const REVIEW_DIR = path.join(REPO, "products", "herbarium", "design_documents", "dashboard-review");
const ACCOUNT_FILE = path.join(REVIEW_DIR, "audit-account.txt");

const argEmail = process.argv[2] === "--email" ? process.argv[3] : undefined;
const emailArg = argEmail ? ` --email ${argEmail}` : "";
// Optional persistent browser profile so follow-up probes reuse the same
// device database: --profile <dir>. Without it each run starts fresh.
const profileIndex = process.argv.indexOf("--profile");
const PROFILE_DIR = profileIndex === -1 ? null : process.argv[profileIndex + 1];

console.log("prepare-audit-account: signing in...");
const out = execFileSync(`pnpm product signin --url ${BASE}${emailArg}`, {
  encoding: "utf8",
  timeout: 120000,
  shell: true,
});

const printedAddress = (out.split("\n").map((l) => l.trim()).find((l) => l.startsWith("signin: ")) ?? "").slice("signin: ".length);
const cookieLine = out.split("\n").map((l) => l.trim()).find((l) => l.startsWith("fpl_sid="));

if (!printedAddress || !cookieLine) {
  console.error("prepare-audit-account: signin printed no address or no fpl_sid cookie");
  console.error(out.slice(0, 500));
  process.exit(1);
}

const sid = cookieLine.slice("fpl_sid=".length);
console.log(`prepare-audit-account: signed in as ${printedAddress}`);

fs.mkdirSync(REVIEW_DIR, { recursive: true });
fs.writeFileSync(ACCOUNT_FILE, `${printedAddress}\n`);
console.log(`prepare-audit-account: wrote ${path.relative(REPO, ACCOUNT_FILE)}`);

// --- Seed photographs: plant photographs from the shared image catalog
// (C-011 ruling: the model answers every trait unseen for generated prop
// PNGs, so the seed uses catalog plant photographs, whole-catalog search;
// `pnpm product images find` matches none of tree/birch/forest/fern-leaf).
// Specimens 1-3 are broadleaf herbs (olive / sage / basil, each confirmed
// to its own species); 4 is a dune grass (ties the two Poaceae genera);
// 5 is a fern and sensitive.
const photoFiles = [
  "ll-033-polyphenol-olive-oil-borosilicate-carafe.png",
  "dw-077-periodontics-botanical-sage-stoneware-wellness.png",
  "tk-099-everyday-home-calm-mineral-tin-espresso.png",
  "ll-019-coastal-sea-oats-morning-dew-bokeh.png",
  "ll-036-unfurling-coastal-fern-frond-sea-mist.png",
].map((name) => path.join(REPO, "catalogs", "images", "rendered", name));
console.log("prepare-audit-account: catalog plant photos:", photoFiles.join(", "));

async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(600);
}

const confirmedNames = [];
let tieRepaired = 0;
let tiedHref = "";

const launchOptions = {
  viewport: { width: 1440, height: 900 },
  // Prop position (Kaisaniemi Botanic Garden, Helsinki); the chip records it per shot.
  geolocation: { latitude: 60.1753, longitude: 24.9485 },
  permissions: ["geolocation"],
};
const browser = PROFILE_DIR
  ? await chromium.launchPersistentContext(PROFILE_DIR, { ...launchOptions, headless: true })
  : await chromium.launch();
try {
  const context = PROFILE_DIR
    ? browser
    : await browser.newContext(launchOptions);
  await context.addCookies([{ name: "fpl_sid", value: sid, domain: "localhost", path: "/" }]);

  const page = await context.newPage();
  // CORE-28 proof: count every model call. The sensitive specimen (5) must
  // add zero generateContent requests: its photograph never leaves the device.
  let genCalls = 0;
  page.on("response", (response) => {
    if (/generateContent/i.test(response.url())) genCalls += 1;
  });
  // Failure forensics (outing/circle first-load defect): log console errors
  // and failed or module-API-error responses for the whole seed run.
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`prepare-audit-account: console.error: ${msg.text().slice(0, 300)}`);
  });
  page.on("requestfailed", (req) => {
    console.log(`prepare-audit-account: REQFAIL ${req.method()} ${req.url().slice(0, 140)} ${req.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (response.url().includes("/api/modules/") && response.status() >= 400) {
      response.text().then((body) => {
        console.log(`prepare-audit-account: APIERR ${response.status()} ${response.url().split("/api/modules/")[1].slice(0, 60)} ${body.slice(0, 300)}`);
      }).catch(() => undefined);
    }
  });

  // -1. Settings: Prefer in cloud through the page's own control (§3.6 step 3,
  // CORE-11/CORE-12: the audit browser has no on-device model).
  console.log("prepare-audit-account: setting lane to Prefer in cloud...");
  await page.goto(`${BASE}/dashboard/settings`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  const laneSelect = page.locator("#settings-lane");
  await laneSelect.waitFor({ state: "visible", timeout: 15000 });
  await laneSelect.selectOption("prefer_in_cloud");
  await page.getByRole("button", { name: "Save the settings" }).click();
  await page.waitForTimeout(1500);
  await settle(page);
  const settingsText = await page.locator("main").first().innerText().catch(() => "");
  if (!/settings were saved/i.test(settingsText)) {
    console.error("prepare-audit-account: lane save not confirmed");
    process.exit(1);
  }
  console.log("prepare-audit-account: lane saved as Prefer in cloud");

  // 0. Flora: import a five-species key written in the extractor's own
  // trait vocabulary (TRAIT_HINTS: the single upload photo carries organ
  // leaf, so only leaf.* traits are ever observed). Every rule value below
  // is a value the cloud model really reported for the matching catalog
  // photograph (trait-discovery probes, whole-catalog search): olive and
  // sage separate on leaf.surface, basil on leaf.shape, and the two dune
  // grasses of Poaceae hold identical coarse rules, so the fourth specimen
  // ties and the cloud verdict path repairs it. Same title/region/licence
  // lands every page in the same pack.
  console.log("prepare-audit-account: importing key...");
  const keyPages = [
    "Family: Oleaceae\nGenus: Olea\nSpecies: Olea europaea L. | Olive\nleaf.arrangement = opposite [leaf]\nleaf.margin = entire [leaf]\nleaf.shape = lanceolate [leaf]\nleaf.venation = pinnate [leaf]\nleaf.compound = simple [leaf]\nleaf.surface = smooth [leaf]",
    "Family: Lamiaceae\nGenus: Salvia\nSpecies: Salvia officinalis L. | Sage\nleaf.margin = entire [leaf]\nleaf.shape = lanceolate [leaf]\nleaf.venation = pinnate [leaf]\nleaf.compound = simple [leaf]\nleaf.surface = hairy [leaf]",
    "Family: Lamiaceae\nGenus: Ocimum\nSpecies: Ocimum basilicum L. | Basil\nleaf.margin = entire [leaf]\nleaf.shape = ovate [leaf]\nleaf.venation = pinnate [leaf]\nleaf.compound = simple [leaf]\nleaf.surface = smooth [leaf]",
    "Family: Poaceae\nGenus: Ammophila\nSpecies: Ammophila arenaria Link | Marram grass\nleaf.shape = linear [leaf]\nleaf.venation = parallel [leaf]",
    "Family: Poaceae\nGenus: Uniola\nSpecies: Uniola paniculata L. | Sea oats\nleaf.shape = linear [leaf]\nleaf.venation = parallel [leaf]",
  ];
  for (const content of keyPages) {
    await page.goto(`${BASE}/dashboard/flora/import`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await settle(page);
    await page.locator("#keyimport-title").fill("Coastal plants (audit seed)");
    await page.locator("#keyimport-region").fill("Coasts");
    await page.locator("#keyimport-licence").fill("CC-BY-4.0");
    await page.locator("#keyimport-attribution").fill("Audit seed key compiled from standard flora descriptions.");
    await page.locator("#keyimport-content").fill(content);
    await page.getByRole("button", { name: "Import the key" }).click();
    await page.waitForTimeout(1500);
    await settle(page);
  }

  // 1. Ready: download the first key pack.
  console.log("prepare-audit-account: downloading key pack...");
  await page.goto(`${BASE}/dashboard/ready`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  const packSelect = page.locator("#ready-pack");
  await packSelect.waitFor({ state: "visible", timeout: 15000 });
  const packCount = await packSelect.locator("option").count();
  console.log(`prepare-audit-account: ${packCount} pack(s) listed`);
  if (packCount === 0) {
    console.error("prepare-audit-account: no key pack to download");
    process.exit(1);
  }
  await packSelect.selectOption({ index: 0 });
  await page.getByRole("button", { name: "Download" }).first().click();
  await page.waitForTimeout(1500);
  await settle(page);

  // 2. Capture 5 specimens (the fifth sensitive), one uploaded photo each.
  for (let specimen = 1; specimen <= 5; specimen += 1) {
    console.log(`prepare-audit-account: capturing specimen ${specimen}/5...`);
    await page.goto(`${BASE}/dashboard/capture`, { waitUntil: "domcontentloaded", timeout: 30000 });
    await settle(page);
    const upload = page.locator('input[type="file"]');
    await upload.waitFor({ state: "attached", timeout: 15000 });
    await upload.setInputFiles(photoFiles[specimen - 1]);
    await page.waitForTimeout(1200);
    if (specimen === 5) {
      await page.getByText("Mark as sensitive").click();
      console.log("prepare-audit-account: specimen 5 marked sensitive");
    }
    const genBefore = genCalls;
    const done = page.getByRole("button", { name: "Done" });
    await done.waitFor({ state: "visible", timeout: 15000 });
    await done.click();
    // The sensitive specimen stays device-bound (CORE-28): capture saves it
    // but identify makes no cloud call, so no results link appears. Assert
    // that honest unidentified state instead of following results.
    if (specimen === 5) {
      await page.waitForTimeout(12000);
      await settle(page);
      const sensitiveBody = await page.locator("main").first().innerText().catch(() => "");
      // The rebuilt bundle must show the dedicated sensitive wording
      // (C-015 second finding), not the generic capture failure.
      if (!/Sensitive specimen kept on this device/i.test(sensitiveBody)) {
        console.error(`prepare-audit-account: sensitive specimen shows no withheld wording: ${sensitiveBody.slice(0, 500)}`);
        process.exit(1);
      }
      console.log(`prepare-audit-account: specimen 5 saved sensitive, device-bound: ${sensitiveBody.replace(/\s+/g, " ").slice(0, 200)}`);
      // CORE-28 proof: the sensitive capture must add zero model calls.
      if (genCalls !== genBefore) {
        console.error(`prepare-audit-account: BLOCKER — sensitive specimen made ${genCalls - genBefore} generateContent call(s)`);
        process.exit(1);
      }
      console.log(`prepare-audit-account: CORE-28 proof — generateContent calls during sensitive capture: 0 (total ${genCalls})`);
      await settle(page);
      continue;
    }
    const resultsLink = page.getByRole("link", { name: "See the results" });
    try {
      await resultsLink.waitFor({ state: "visible", timeout: 30000 });
    } catch (error) {
      const captureBody = await page.locator("main").first().innerText().catch(() => "");
      console.error(`prepare-audit-account: specimen ${specimen} never reached results: ${captureBody.replace(/\s+/g, " ").slice(0, 600)}`);
      throw error;
    }
    const href = await resultsLink.getAttribute("href");
    console.log(`prepare-audit-account: specimen ${specimen} captured -> ${href}`);

    // 3. Results: confirm; resolve the tie when the banner shows one.
    await resultsLink.click();
    await settle(page);
    await page.waitForTimeout(3000);
    const verdictBody = await page.locator("main").first().innerText().catch(() => "");
    console.log(`prepare-audit-account: specimen ${specimen} verdict: ${verdictBody.replace(/\s+/g, " ").slice(0, 1200)}`);
    const resolve = page.getByRole("button", { name: "Ask the cloud for a second opinion" });
    if (await resolve.isVisible({ timeout: 4000 }).catch(() => false)) {
      await resolve.click();
      await page.waitForTimeout(10000);
      await settle(page);
      tieRepaired += 1;
      tiedHref = href ?? "";
      const verdict = await page.locator("main").first().innerText().catch(() => "");
      console.log(`prepare-audit-account: tie repair requested for ${href}: ${verdict.replace(/\s+/g, " ").slice(0, 300)}`);
    }
    console.log(`prepare-audit-account: generateContent calls for specimen ${specimen}: ${genCalls - genBefore} (total ${genCalls})`);
    if (specimen <= 3) {
      const confirm = page.getByRole("button", { name: "Confirm" }).first();
      await confirm.waitFor({ state: "visible", timeout: 15000 });
      await confirm.click();
      await page.waitForTimeout(1500);
      const body = await page.locator("main").first().innerText().catch(() => "");
      const confirmedLine = body.split("\n").map((l) => l.trim()).find((l) => l.startsWith("If this is your plant")) ?? "";
      const name = confirmedLine.replace(/^If this is your plant, confirm it below\.\s*/i, "").trim() || `specimen-${specimen}`;
      confirmedNames.push(name);
      console.log(`prepare-audit-account: confirmed "${name}"`);
    }
    await settle(page);
  }
  console.log(`prepare-audit-account: confirmed ${confirmedNames.length}, ties repaired ${tieRepaired}`);

  // 3b. Circle activity: the audit account suggests a species on the tied
  // record through the record's suggestion form (a real botanist action, no
  // model call; DP-LANDING screen-3 needs a suggestion in the timeline).
  // Uses Uniola paniculata, a species of the imported key. The tied record
  // is the specimen whose results showed the tie banner (tracked above),
  // never a hardcoded id.
  if (tiedHref === "") {
    console.error("prepare-audit-account: no tied record was repaired; cannot suggest");
    process.exit(1);
  }
  const tiedId = tiedHref.split("/").pop() ?? "";
  console.log(`prepare-audit-account: suggesting a species on the tied record ${tiedId}...`);
  await page.goto(`${BASE}/dashboard/records/${tiedId}`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  const suggestSelect = page.getByLabel("Suggest a species");
  await suggestSelect.waitFor({ state: "visible", timeout: 30000 });
  const suggestOptions = await suggestSelect.locator("option").evaluateAll((els) =>
    els.map((e) => ({ value: e.getAttribute("value") ?? "", label: (e.textContent ?? "").trim() })));
  const uniola = suggestOptions.find((o) => o.value !== "" && /uniola/i.test(o.label));
  if (!uniola) {
    console.log(`prepare-audit-account: suggestion options: ${JSON.stringify(suggestOptions).slice(0, 500)}`);
    console.error("prepare-audit-account: no Uniola option in the suggestion form");
    process.exit(1);
  }
  await suggestSelect.selectOption(uniola.value);
  await page.getByRole("button", { name: "Suggest a species" }).first().click();
  await page.waitForTimeout(2000);
  const activityTab = page.getByRole("tab", { name: /^activity$/i });
  if (await activityTab.count() > 0) {
    await activityTab.first().click();
    await page.waitForTimeout(2000);
  }
  const suggestedBody = await page.locator("main").last().innerText().catch(() => "");
  if (!/Suggested Uniola/i.test(suggestedBody)) {
    console.error("prepare-audit-account: suggestion did not appear in the timeline");
    process.exit(1);
  }
  console.log("prepare-audit-account: suggested Uniola paniculata on the tied record");

  // 4. Records: 5 rows.
  console.log("prepare-audit-account: reading records...");
  await page.goto(`${BASE}/dashboard/records`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  const recordsText = await page.locator("main").first().innerText();
  const recordsLine = recordsText.split("\n").map((l) => l.trim()).find((l) => /records,/.test(l)) ?? "";
  console.log(`prepare-audit-account: ${recordsLine}`);

  // 5. Outing: save the sheet with the confirmed names.
  console.log("prepare-audit-account: saving outing sheet...");
  await page.goto(`${BASE}/dashboard/outing`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  try {
    const dayLogSelect = page.locator("#outing-day-log");
    await dayLogSelect.waitFor({ state: "visible", timeout: 30000 });
    const options = await dayLogSelect.locator("option").evaluateAll((els) => els.map((e) => e.getAttribute("value")));
    console.log(`prepare-audit-account: outing day logs: ${JSON.stringify(options)}`);
    if (options.length > 0 && options[0]) await dayLogSelect.selectOption(options[0] ?? "");
  } catch (error) {
    console.error("prepare-audit-account: no outing day log selector");
    process.exit(1);
  }
  // Read-only device-DB dump for diagnosis (no cloud calls): lists every
  // row of the product's own stores so a failure carries its data state.
  async function dumpDeviceDb() {
    try {
      const dump = await page.evaluate(async () => {
        const open = indexedDB.open("herbarium-device");
        const db = await new Promise((resolve, reject) => {
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        const out = {};
        for (const store of Array.from(db.objectStoreNames)) {
          if (!/^(specimen|confirmation|verdict|day_log|outing_target)$/.test(store)) continue;
          const rows = await new Promise((resolve, reject) => {
            const tx = db.transaction(store, "readonly");
            const req = tx.objectStore(store).getAll();
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          out[store] = (rows ?? []).map((row) => {
            const slim = {};
            for (const [key, value] of Object.entries(row)) {
              const text = JSON.stringify(value) ?? "";
              slim[key] = text.length > 220 ? `${text.slice(0, 220)}…(${text.length})` : value;
            }
            return slim;
          });
        }
        db.close();
        return out;
      });
      console.log(`prepare-audit-account: device dump: ${JSON.stringify(dump).slice(0, 8000)}`);
    } catch (error) {
      console.log(`prepare-audit-account: device dump failed: ${String(error).slice(0, 200)}`);
    }
  }
  const targets = page.locator("#outing-targets");
  try {
    await targets.waitFor({ state: "visible", timeout: 30000 });
  } catch (error) {
    // One reload-and-retry: the first load in a long session can lose a race
    // (the copied profile renders the same sheet on a clean load).
    try {
      const firstBody = await page.locator("main").first().innerText().catch(() => "");
      console.log(`prepare-audit-account: outing first-load body: ${firstBody.replace(/\s+/g, " ").slice(0, 400)}`);
    } catch { /* evidence already printed */ }
    console.log("prepare-audit-account: outing first load failed, reloading once...");
    await page.reload();
    await settle(page);
    try {
      const retrySelect = page.locator("#outing-day-log");
      await retrySelect.waitFor({ state: "visible", timeout: 30000 });
      const retryOptions = await retrySelect.locator("option").evaluateAll((els) => els.map((e) => e.getAttribute("value")));
      if (retryOptions.length > 0 && retryOptions[0]) await retrySelect.selectOption(retryOptions[0] ?? "");
    } catch { /* fall through to the evidence branch */ }
  }
  try {
    await targets.waitFor({ state: "visible", timeout: 30000 });
  } catch (error) {
    const outingBody = await page.locator("main").first().innerText().catch(() => "");
    console.error(`prepare-audit-account: outing sheet never rendered: ${outingBody.replace(/\s+/g, " ").slice(0, 500)}`);
    await dumpDeviceDb();
    process.exit(1);
  }
  const sheetNames = confirmedNames.length > 0 ? confirmedNames : ["Olea europaea", "Salvia officinalis"];
  await targets.fill(sheetNames.join("\n"));
  await page.getByRole("button", { name: "Save the sheet" }).click();
  await page.waitForTimeout(1500);
  await settle(page);

  // 6. Circle: invite one member.
  console.log("prepare-audit-account: inviting circle member...");
  await page.goto(`${BASE}/dashboard/circle`);
  await settle(page);
  try {
    const dayLogSelect = page.locator("#circle-day-log");
    await dayLogSelect.waitFor({ state: "visible", timeout: 30000 });
    const options = await dayLogSelect.locator("option").evaluateAll((els) => els.map((e) => e.getAttribute("value")));
    if (options.length > 0 && options[0]) await dayLogSelect.selectOption(options[0] ?? "");
  } catch { /* day log list may already be set */ }
  async function circleReady() {
    try {
      await page.locator("#circle-invite-email").waitFor({ state: "visible", timeout: 30000 });
      return true;
    } catch {
      return false;
    }
  }
  if (!(await circleReady())) {
    console.log("prepare-audit-account: circle first load failed, reloading once...");
    await page.reload();
    await settle(page);
  }
  const inviteInput = page.locator("#circle-invite-email");
  try {
    await inviteInput.waitFor({ state: "visible", timeout: 30000 });
  } catch (error) {
    const circleBody = await page.locator("main").first().innerText().catch(() => "");
    console.error(`prepare-audit-account: circle invite never rendered: ${circleBody.replace(/\s+/g, " ").slice(0, 500)}`);
    process.exit(1);
  }
  await inviteInput.fill("circle-friend@example.test");
  await page.getByRole("button", { name: "Invite" }).click();
  await page.waitForTimeout(1500);
  const circleText = await page.locator("main").first().innerText().catch(() => "");
  console.log(`prepare-audit-account: circle invited=${/invitation was sent/i.test(circleText)}`);

  // 7. Lanes: read the day's runs.
  console.log("prepare-audit-account: reading lanes...");
  await page.goto(`${BASE}/dashboard/lanes`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await settle(page);
  const lanesText = await page.locator("main").first().innerText().catch(() => "");
  console.log(`prepare-audit-account: lanes ${(lanesText.replace(/\s+/g, " ").slice(0, 160))}`);
} finally {
  await browser.close();
}

console.log("prepare-audit-account: done");
