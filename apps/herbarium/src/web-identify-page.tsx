// The first screen at /dashboard: take or choose a photograph, see the name of the plant at once, scroll for the details.
"use client";
import * as React from "react";
import type { AiPort } from "@fp/contract";
import { createPageAi } from "./host/page-host.js";
import { openPhotoStore } from "./host/photo-store.js";
import type { PhotoStore } from "./host/photo-store.js";
import { displayName, loadIndex, startStoringText } from "./web-catalog.js";
import type { CatalogIndex } from "./web-catalog.js";
import { nameFromPhoto, titleOf } from "./web-identify-namer.js";
import type { NameResult } from "./web-identify-namer.js";
import { SpeciesDetails } from "./web-species-details.js";
import { SAMPLES, SamplesDialog } from "./web-identify-samples.js";
import { saveFind } from "./web-finds.js";

const PHOTOS_DB = "herbarium-photos";
const MAX_SIDE = 1024;

type Phase = { name: "idle" } | { name: "working"; preview: string } | { name: "done"; preview: string; result: NameResult };

// Photographs are shrunk to 1024 px on the long side: the model needs no more, and the upload stays small.
export async function shrinkToJpeg(blob: Blob): Promise<{ bytes: Uint8Array; thumb: string; url: string }> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const draw = (factor: number, quality: number): Promise<Blob> => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) =>
      canvas.toBlob((out) => (out === null ? reject(new Error("The photo could not be read.")) : resolve(out)), "image/jpeg", quality),
    );
  };
  const full = await draw(scale, 0.85);
  const small = await draw(Math.min(1, 160 / Math.max(bitmap.width, bitmap.height)), 0.7);
  const thumb = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(small);
  });
  bitmap.close();
  return { bytes: new Uint8Array(await full.arrayBuffer()), thumb, url: URL.createObjectURL(full) };
}

// The device model goes first only when it is ready now. A browser that has the API but has not fetched the model
// would make the person wait for the download, so the cloud answers first there.
async function prefersDevice(): Promise<boolean> {
  if (typeof location !== "undefined" && new URLSearchParams(location.search).get("lane") === "cloud") return false;
  const scope = globalThis as { LanguageModel?: { availability?: (options?: unknown) => Promise<string> }; Capacitor?: unknown };
  // The Android app is the hosted site in a WebView: no Prompt API there, so the cloud model answers first.
  const api = scope.LanguageModel;
  if (api === undefined || typeof api.availability !== "function") return false;
  try {
    const state = await Promise.race([api.availability({ expectedInputs: [{ type: "text" }, { type: "image" }] }), new Promise<string>((resolve) => setTimeout(() => resolve("unknown"), 1500))]);
    return state === "available";
  } catch {
    return false;
  }
}

export default function Page(props: { params: Record<string, string> }): JSX.Element {
  void props.params;
  const [phase, setPhase] = React.useState<Phase>({ name: "idle" });
  const [samplesOpen, setSamplesOpen] = React.useState(false);
  const [step, setStep] = React.useState("Looking at the plant...");
  const ready = React.useRef<{ ai: AiPort; store: PhotoStore; index: CatalogIndex } | null>(null);
  const [setupError, setSetupError] = React.useState<string | null>(null);

  async function setup(): Promise<{ ai: AiPort; store: PhotoStore; index: CatalogIndex }> {
    if (ready.current !== null) return ready.current;
    const store = await openPhotoStore(indexedDB, PHOTOS_DB);
    const index = await loadIndex(fetch);
    if (index === null) throw new Error("The plant catalog could not be loaded. Check the connection and try again.");
    startStoringText(index);
    const ai = await createPageAi({ photos: store });
    ready.current = { ai, store, index };
    return ready.current;
  }

  // Warm the model and the catalog while the person lines up the shot.
  React.useEffect(() => {
    void setup().catch((error: unknown) => setSetupError(error instanceof Error ? error.message : "The app could not start."));
  }, []);

  async function identify(blob: Blob): Promise<void> {
    setSetupError(null);
    try {
      setStep("Reading your photo. This can take a few seconds on a phone...");
      setPhase({ name: "working", preview: "" });
      await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
      const shrunk = await shrinkToJpeg(blob);
      setStep("Looking at the plant...");
      setPhase({ name: "working", preview: shrunk.url });
      const deps = await setup();
      const ref = `identify-${Date.now()}`;
      await deps.store.put(ref, shrunk.bytes, "image/jpeg");
      const result = await nameFromPhoto(
        { ai: deps.ai, photos: deps.store, index: deps.index, fetcher: (input, init) => fetch(input, init), online: () => navigator.onLine, clock: () => Date.now(), step: setStep },
        ref,
        (await prefersDevice()) ? "device" : "cloud",
      );
      if (result.status === "ok" && result.item !== null) {
        saveFind({
          id: ref,
          at: new Date().toISOString(),
          title: titleOf(result),
          scientific: result.naming.scientific,
          key: result.item?.k ?? null,
          thumb: shrunk.thumb,
        });
      }
      setPhase({ name: "done", preview: shrunk.url, result });
    } catch (error) {
      setPhase({ name: "idle" });
      setSetupError(error instanceof Error ? error.message : "The photo could not be identified.");
    }
  }

  function onFile(event: React.ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file !== undefined) void identify(file);
  }

  async function onSample(n: number): Promise<void> {
    setSamplesOpen(false);
    try {
      const response = await fetch(`/samples/sample-${n}.jpg`);
      await identify(await response.blob());
    } catch {
      setSetupError("The sample photo could not be loaded.");
    }
  }

  const busy = phase.name === "working";
  const preview = phase.name === "idle" || phase.preview === "" ? null : phase.preview;
  return (
    <div className="hb-identify">
      <h1 className="hb-sr-only">Identify a plant</h1>
      <div className="hb-identify-actions">
        <label className="hb-camera-button" aria-disabled={busy}>
          <input type="file" accept="image/*" capture="environment" onChange={onFile} disabled={busy} />
          <span>{phase.name === "idle" ? "Take a photo" : "Take another photo"}</span>
        </label>
        <label className="hb-secondary-button" aria-disabled={busy}>
          <input type="file" accept="image/*" onChange={onFile} disabled={busy} />
          <span>Choose a photo</span>
        </label>
        <button type="button" className="hb-secondary-button" onClick={() => setSamplesOpen(true)} disabled={busy}>
          Upload Sample
        </button>
      </div>
      {setupError === null ? null : (
        <p role="alert" className="hb-error">{setupError}</p>
      )}
      {preview === null && phase.name !== "working" ? (
        <p className="hb-hint">Point the camera at a plant. Its name appears here in a few seconds.</p>
      ) : preview === null ? null : (
        <img className="hb-preview" src={preview} alt="The photo being identified" />
      )}
      {phase.name === "working" ? (
        <p role="status" className="hb-working"><span className="hb-spinner" aria-hidden="true" />{step}</p>
      ) : null}
      {phase.name === "done" ? <Answer result={phase.result} catalogSize={ready.current?.index.species.length ?? 0} /> : null}
      {samplesOpen ? <SamplesDialog samples={SAMPLES} onPick={(n) => void onSample(n)} onClose={() => setSamplesOpen(false)} /> : null}
    </div>
  );
}

// About 390,000 vascular plant species are known to science (Royal Botanic Gardens, Kew, State of the World's Plants, 2016).
const KNOWN_SPECIES = 390000;

// The second line of every "Not recognized": how much of the plant world the catalog covers.
function CatalogCoverage(props: { size: number }): JSX.Element | null {
  if (props.size <= 0) return null;
  const fmt = (n: number): string => n.toLocaleString("en-US");
  return (
    <p className="hb-hint">
      Current database size is {fmt(props.size)} items out of about {fmt(KNOWN_SPECIES)} known plant species. Expanding the database is a work in progress.
    </p>
  );
}

function Answer(props: { result: NameResult; catalogSize: number }): JSX.Element {
  const { result } = props;
  if (result.status === "error") return <p role="alert" className="hb-error">{result.message}</p>;
  if (result.status === "none") {
    return (
      <section className="hb-answer" aria-live="polite">
        <p className="hb-name">No plant found</p>
        <p>The photo does not seem to show a plant. Move closer to a leaf or a flower and try again.</p>
      </section>
    );
  }
  // A name the catalog does not know is never shown: the model's guess is not an answer.
  if (result.item === null || result.entry === null) {
    if (result.genus.length > 0) {
      return (
        <section className="hb-answer" aria-live="polite">
          <p className="hb-name">{result.naming.scientific}</p>
          <p className="hb-scientific">Genus. The species could not be told from the photo.</p>
          <p>These species of the genus are in the catalog:</p>
          <ul className="hb-flora-list">
            {result.genus.map((item) => (
              <li key={item.k}>
                <a href={`/dashboard/flora/${item.k}`}>
                  <strong>{displayName(item)}</strong>
                  <div><i>{item.s}</i></div>
                </a>
              </li>
            ))}
          </ul>
        </section>
      );
    }
    if (result.verified === false) {
      return (
        <section className="hb-answer" aria-live="polite">
          <p className="hb-name">Not recognized</p>
          <p>The photo does not look like any plant in the catalog.</p>
          <CatalogCoverage size={props.catalogSize} />
        </section>
      );
    }
    if (result.problems.length > 0) {
      return (
        <section className="hb-answer" aria-live="polite">
          <p className="hb-name">Could not check</p>
          <p role="alert" className="hb-error">{result.problems.join(" ")}</p>
        </section>
      );
    }
    return (
      <section className="hb-answer" aria-live="polite">
        <p className="hb-name">Not recognized</p>
        <p>This plant is not in the catalog.</p>
        <CatalogCoverage size={props.catalogSize} />
      </section>
    );
  }
  const seconds = (result.ms / 1000).toFixed(1);
  const where = result.lane === "on_device" ? "On this device" : "In the cloud";
  const evidence = result.evidence;
  const checked = evidence === null ? 0 : evidence.agree.length + evidence.differ.length;
  return (
    <section className="hb-answer" aria-live="polite">
      <p className="hb-name">{result.certainty === "low" ? "Possibly " : ""}{titleOf(result)}</p>
      <p className="hb-scientific"><i>{result.naming.scientific}</i>{result.entry === null || result.entry.family === "" ? "" : ` - ${result.entry.family}`}</p>
      <p className="hb-chips">
        <span className="hb-chip">{where}, {seconds} s</span>
        {evidence !== null && checked > 0 ? (
          <span className="hb-chip">{evidence.agree.length} of {checked} traits agree with the catalog</span>
        ) : null}
        {result.verified === true ? (
          <span className="hb-chip">{result.certainty === "low" ? "Possible match, compared with the catalog photos" : result.certainty === "medium" ? "Likely match, compared with the catalog photos" : "Looks like the catalog photos"}</span>
        ) : null}
        {result.verified === null ? <span className="hb-chip">Not compared with the catalog photos</span> : null}
      </p>
      {result.others.length === 0 ? null : (
        <p className="hb-hint">
          It could also be:{" "}
          {result.others.map((item, i) => (
            <span key={item.k}>
              {i === 0 ? "" : ", "}
              <a href={`/dashboard/flora/${item.k}`}>{displayName(item)}</a>
            </span>
          ))}
        </p>
      )}
      {result.entry === null ? (
        <p className="hb-hint">Name from the model only. Details are not in the catalog yet.</p>
      ) : (
        <SpeciesDetails entry={result.entry} evidence={evidence} />
      )}
    </section>
  );
}

