# Herbarium

**Photograph a plant. See its name.**

Herbarium names a plant from one photograph and shows the evidence: where the answer was worked out (on the device or in the cloud), how sure the app is, and the plant's details. It is an **Android app** that people install and use outdoors, and the same code runs as a **web app**. It was built for **#BuildHybridAI 2026** with **Firebase AI Logic hybrid inference**.

- Hosted web app: https://herbarium-573089466125.us-east5.run.app (a test account is in the testing instructions of the Devpost submission)
- Android app: `android-app` (Capacitor shell that opens the hosted app; build instructions below)
- Catalog today: **5,241 plants** (513 from Finland and 4,728 from the United States), about 1.3 percent of the roughly 390,000 known plant species. Expanding it is work in progress.

## Architecture

![Architecture of Herbarium](docs/architecture.png)

The diagram is rendered from [`docs/architecture.mmd`](docs/architecture.mmd) (mermaid source).

```mermaid
flowchart LR
  P["Person with a phone<br/>photographs a plant"] --> APP["Herbarium app<br/>Android shell and web app"]
  APP -->|"one photo"| FAL["Firebase AI Logic<br/>hybrid inference"]
  RC["Remote Config<br/>chooses the model"] --> FAL
  AC["App Check<br/>protects the endpoint"] --> FAL
  FAL -->|"browser supports it"| NANO["Gemini Nano<br/>on the device"]
  FAL -->|"otherwise"| CLOUD["Gemini<br/>in the cloud"]
  NANO --> CAT
  CLOUD --> CAT["Catalog check<br/>5,241 plants, plain text<br/>cached on the device"]
  CAT --> OUT["Name, certainty<br/>and evidence"]
  CR["Cloud Run<br/>hosts the web app and sign-in"] -.-> APP
```

## How Herbarium meets the hackathon requirements

| Requirement of the hackathon | How Herbarium meets it | Where to look |
|---|---|---|
| Firebase AI Logic is called at runtime | Every model call goes through the Firebase AI Logic SDK (`firebase/ai`). The app calls no other model service. | `packages/hybrid-inference/src/firebase-sdk.ts`, `apps/herbarium/src/host/page-host.ts` |
| Hybrid inference (on-device and cloud) | Mode `PREFER_ON_DEVICE`: Gemini Nano through the Prompt API when the browser can read images now, Gemini in the cloud otherwise. The answer says which one ran. | `packages/hybrid-inference`, `apps/herbarium/src/web-identify-namer.ts` |
| App Check | Calls are attested with App Check (reCAPTCHA Enterprise; a debug token on localhost). | `apps/herbarium/src/host/page-host.ts` |
| Remote Config | The model name and a cloud pause switch come from Remote Config, so the model changes without a new release. | `apps/herbarium/src/host/page-host.ts` |
| More than one platform | One code base runs as a web app and as an installable Android app. | `apps/herbarium`, `android-app` |
| Open-source licence | Apache License 2.0, detectable at `LICENSE`. | `LICENSE`, `NOTICE.md` |
| No production keys or personal data in the repository | None is stored here. The Firebase web config is read from your own `.env.local`. | `apps/herbarium/.env.example` |
| A real problem and a design that fits it | People meet plants outdoors every day and cannot name them; a field guide is heavy, a search is guesswork, and there is often no signal. Herbarium answers from one photograph, keeps the catalog text on the phone, and never shows a name the catalog does not have. | this README, the demo video |

## What it does

- **Identify** (the first screen): take or choose a photo, or press **Upload Sample** to try four photographs. A spinner and a status line say what is happening while the photo is read and compared. The name appears large, with the family, how sure the app is, how long it took and where it ran. Details follow below: photographs with credits, description, quick facts, how to tell the plant apart, and links to Wikipedia.
- **My finds**: the plants you identified, kept on your device.
- **Flora**: search the catalog of 5,241 plants by common or scientific name.
- **Offline**: the text of the catalog is stored on the device after the first visit, so a plant card opens without a connection. The photographs of a card load from Wikimedia Commons when there is a connection; without one the frame says "Image will download when an internet connection is available."

## The Android app

The Android app is a Capacitor shell in `android-app` that opens the hosted web app, so the app and the website are always the same version. To build and install a debug APK you need Android Studio (or the Android SDK) and a Capacitor setup:

```
cd android-app
npm install
npx cap sync android
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

On the phone, open **Herbarium**, sign in, and press **Take a photo** or **Upload Sample**.

## How a photo gets a name (Firebase AI Logic at runtime)

1. `apps/herbarium/src/host/page-host.ts` builds the hybrid client (`createHybrid` of `packages/hybrid-inference`, mode `PREFER_ON_DEVICE`) on the Firebase AI Logic SDK. App Check protects the calls; the model name and the cloud pause switch come from Remote Config.
2. `apps/herbarium/src/web-identify-namer.ts` runs the identification:
   - The **on-device model (Gemini Nano through the Prompt API)** is used first when the browser reports that it can read images now; otherwise the cloud model is used.
   - The model lists up to five likely species and the traits it sees (JSON).
   - Only species that exist in the catalog are kept. The catalog's own reference photographs are then put beside the person's photograph and the cloud model says which candidate it is, or none, and how certain it is.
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

`pnpm build` builds the web app, `pnpm typecheck` type-checks it.

## What was built during the contest

The app was a field-recording tool for botanists (records, circles, maps) before the contest. During the contest it was rebuilt as the identify-first app described above: the Identify screen, the catalog of 5,241 plants with offline text, the hybrid Nano-first flow, the comparison with catalog photographs, the Android app, and the removal of every screen that did not serve naming a plant. The shared packages under `packages/` (UI kit, product shell, contract kit, hybrid inference client) are earlier work of the same author, copied into this repository.

## Honest limits

- On photographs held out from the catalog, the species was right in 6 of 23 tests and the genus in 14 of 23; grasses, sedges and ferns are the weakest. The app shows its best match with the certainty it has, and the other plants it weighed.
- A plant that is not in the catalog is reported as not recognized.
- The cloud model may be slow or busy; the screen says what happened.
- Gemini Nano answers only in a browser that offers it (recent Chrome with the Prompt API and the model downloaded). On the Android app the answers come from the cloud model.

## Licence

Apache License 2.0. See `LICENSE`. Third-party data: see `NOTICE.md`.

