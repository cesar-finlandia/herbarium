# Herbarium

Take a photo of a plant, see its name. Herbarium is a web app (Chrome) built for #BuildHybridAI 2026 with **Firebase AI Logic hybrid inference**: the photo is read by Gemini Nano on the device when the browser has it, and by Gemini in the cloud when it does not or when a second opinion is needed.

Hosted app for judging: see the testing instructions of the Devpost submission (a test account is given there).

## What it does

- **Identify** (the first screen): take or choose a photo, or press **Upload Sample** to try four photographs. The name appears large, with the family, how sure the app is, how long it took and where it ran (on this device or in the cloud). Details follow below: photographs with credits, description, quick facts, how to tell the plant apart, and links to Wikipedia.
- **Flora**: search the preloaded catalog of about 5,000 plants (Finland and the United States) by common or scientific name.
- **My finds**: the plants you identified, kept on your device.
- **Offline**: the text of the catalog is stored on the device after the first visit, so a plant card opens without a connection. The photographs of a card load from Wikimedia Commons when there is a connection; without one the frame says "Image will download when an internet connection is available."

## How a photo gets a name (Firebase AI Logic at runtime)

All model calls go through Firebase AI Logic. The app does not call any other model service.

1. `apps/herbarium/src/host/page-host.ts` builds the hybrid client (`createHybrid` of `packages/hybrid-inference`, mode `PREFER_ON_DEVICE`) on the Firebase AI Logic SDK (`firebase/ai`, see `packages/hybrid-inference/src/firebase-sdk.ts`). App Check protects the calls; the model name and the cloud pause switch come from Remote Config.
2. `apps/herbarium/src/web-identify-namer.ts` runs the identification:
   - The **on-device model (Gemini Nano through the Prompt API)** is used first when Chrome reports that it can read images now; otherwise the cloud model is used.
   - The model lists up to five likely species and the traits it sees (JSON).
   - Only species that exist in the catalog are kept. The catalog's own reference photographs are then put beside the person's photograph and the **cloud model** says which candidate it is, or none, and how certain it is.
   - If none of the model's names fits, the model is shown the catalog's list of genera and then of species and picks from it, so it can only choose plants the catalog has.
   - A name the catalog does not have is never shown. A genus is shown only when the model's candidates agree on it.
   - Offline, only the on-device model runs and the answer is marked as not compared with the catalog photographs.
3. The answer says where it ran ("On this device" or "In the cloud") and how long it took.

## The catalog

`apps/herbarium/public/catalog/` holds the text of each plant (names, family, description, trait notes, links, photograph addresses with credit and licence). It is built from open sources by the scripts in `products/herbarium/scripts/catalog/`:

- names and how often a species is recorded: GBIF (CC0 and CC BY)
- descriptions: Wikipedia (CC BY-SA 4.0), with the page address kept
- photographs: Wikimedia Commons (CC0, CC BY, CC BY-SA, public domain), loaded from Commons with the author, licence and source page shown under each photograph

See `NOTICE.md`.

## Run it

Requirements: Node 22, pnpm 9.

```
pnpm install
cp apps/herbarium/.env.example apps/herbarium/.env.local   # then fill in your own Firebase web config
echo "NEXT_PUBLIC_OPEN_ACCESS=1" >> apps/herbarium/.env.local
pnpm dev
```

Open http://localhost:3000/dashboard in Chrome.

You need your own Firebase project with Firebase AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise, or a debug token on localhost) and Remote Config (`model_name`, `cloud_paused`, `limited_use_tokens`). No key or secret is in this repository.

`NEXT_PUBLIC_OPEN_ACCESS=1` runs the app without a sign-in: identification, the Flora catalog and My finds need no account (the models are reached through Firebase AI Logic, the catalog is static files, and the finds stay on the device). The hosted app asks for an account; a test account is in the testing instructions of the submission.

`pnpm build` builds the web app, `pnpm typecheck` type-checks it. The Android shell is in `products/herbarium/android` (Capacitor, it opens the hosted web app).
## What was built during the contest

The app was a field-recording tool for botanists (records, circles, maps) before the contest. During the contest it was rebuilt as the identify-first app described above: the Identify screen, the catalog of about 5,000 plants with offline text, the hybrid Nano-first flow, the comparison with catalog photographs, and the removal of every screen that did not serve naming a plant. The shared packages under `packages/` (UI kit, product shell, contract kit, hybrid inference client) are earlier work of the same author, copied into this repository.

## Honest limits

- A single photograph cannot always tell cultivated or look-alike plants apart. The app then shows its best match with the certainty it has, and the other plants it weighed.
- A plant that is not in the catalog is reported as not recognized.
- The cloud model may be slow or busy; the screen says what happened.

## Licence

Apache License 2.0. See `LICENSE`. Third-party data: see `NOTICE.md`.
