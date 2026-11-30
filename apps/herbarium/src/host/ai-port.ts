// apps/herbarium/src/host/ai-port.ts — the model port (DP-APP-HOST §5.2).
//
// Every model call goes through this port. The lane comes from `runs.lane_decision` and
// `workspace` and is carried in the role as `<role>@<lane>`; the port only obeys it:
// `on_device` calls the hybrid client with `ONLY_ON_DEVICE`, `in_cloud` with
// `ONLY_IN_CLOUD`. Photographs stay in the device store keyed by `ref`; the `photo:<ref>`
// lines of the prompt become the images of the call and are removed from the prompt.
import { err, makeError, ok } from "@fp/kernel";
import type { Result } from "@fp/kernel";
import type { AiCallResult, AiPort } from "@fp/contract";
import type { HybridClient, HybridSdk, ModelImage } from "@fp/hybrid-inference";
import { probe } from "@fp/hybrid-inference";
import { STRINGS } from "../ui/strings.js";

export type ModelLane = "on_device" | "in_cloud";

export interface ParsedRole {
  role: string;
  lane: ModelLane;
}

export interface PhotoLookup {
  get(ref: string): Promise<{ bytes: Uint8Array; mime: "image/jpeg" | "image/png" } | null>;
}

export interface AiPortDeps {
  client: HybridClient;
  sdk: Pick<HybridSdk, "availability">;
  photos: PhotoLookup;
  online: () => boolean;
  paused: () => boolean;
  maxImages: number;
  now: () => string;
  // When present and false, the cloud lane has no project: cloud-lane errors
  // answer the honest STRINGS.modelCloudNotConfigured instead of a retry hint.
  cloudConfigured?: () => boolean;
}

const ROLE_PATTERN = /^([a-z]+)@(on_device|in_cloud)$/;
// The workspace prompts name the photograph `Photograph: photo:<ref>`; the
// marker is the trailing `photo:<ref>` token. (C-012: the anchored pattern
// never matched those lines, so no photo bytes ever reached either lane.)
const PHOTO_PATTERN = /(?:^|\s)photo:(\S+)\s*$/;

export function parseRole(role: string): ParsedRole | null {
  const match = ROLE_PATTERN.exec(role);
  const name = match?.[1];
  const lane = match?.[2];
  if (name === undefined || (lane !== "on_device" && lane !== "in_cloud")) return null;
  return { role: name, lane };
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function createAiPort(deps: AiPortDeps): AiPort {
  return {
    async call(req) {
      const parsed = parseRole(req.role);
      if (parsed === null) {
        return err(
          makeError({
            class: "validation",
            code: "ai.bad_role",
            userMessage: "This product does not know this model role.",
            operatorDetail: `createAiPort: bad role ${req.role}`,
            retryable: false,
          }),
        );
      }
      if (parsed.role === "probe") {
        if (parsed.lane === "on_device") {
          const status = await probe(deps.sdk, deps.now);
          return ok({
            text: status.onDevice,
            tokensIn: 0,
            tokensOut: 0,
            costMicros: 0,
            model: "probe",
            provider: parsed.lane,
            cacheStatus: "bypass",
          });
        }
        const text = deps.online() && !deps.paused() ? "reachable" : "unreachable";
        return ok({
          text,
          tokensIn: 0,
          tokensOut: 0,
          costMicros: 0,
          model: "probe",
          provider: parsed.lane,
          cacheStatus: "bypass",
        });
      }
      const refs: string[] = [];
      const kept: string[] = [];
      for (const line of req.instructions.split("\n")) {
        const photo = PHOTO_PATTERN.exec(line);
        const ref = photo?.[1];
        if (ref === undefined) {
          kept.push(line);
        } else if (refs.length < deps.maxImages) {
          refs.push(ref);
        }
      }
      const images: ModelImage[] = [];
      for (const ref of refs) {
        const photo = await deps.photos.get(ref);
        if (photo === null) {
          return err(
            makeError({
              class: "not_found",
              code: "ai.photo_missing",
              userMessage: "A photograph for this call is missing; retake it and try again.",
              operatorDetail: `createAiPort: missing photo ${ref}`,
              retryable: false,
            }),
          );
        }
        images.push({ mimeType: photo.mime, base64: toBase64(photo.bytes) });
      }
      deps.client.setMode(parsed.lane === "on_device" ? "ONLY_ON_DEVICE" : "ONLY_IN_CLOUD");
      const outcome = await deps.client.call(
        {
          prompt: kept.join("\n"),
          images,
          responseSchemaJson: null,
          maxOutputTokens: req.maxOutputTokens ?? 600,
        },
        { purpose: parsed.role, forbidCloud: parsed.lane === "on_device" },
      );
      // A page error tells the user which lane was missing, in the words of
      // ui/strings.ts. The codes stay the hybrid client's own.
      if (outcome.status === "error") {
        if (outcome.error.code === "lane.on_device_unavailable") {
          return err(makeError({ ...outcome.error, userMessage: STRINGS.modelOnDeviceMissing }));
        }
        if (parsed.lane === "in_cloud" && deps.cloudConfigured?.() === false) {
          return err(makeError({ ...outcome.error, userMessage: STRINGS.modelCloudNotConfigured }));
        }
        if (parsed.lane === "in_cloud" && !deps.online()) {
          return err(makeError({ ...outcome.error, userMessage: STRINGS.offlineNotice }));
        }
        return outcome;
      }
      const record = outcome.value.record;
      const answer: AiCallResult = {
        text: outcome.value.text,
        tokensIn: record.inputTokens ?? 0,
        tokensOut: record.outputTokens ?? 0,
        costMicros: record.costMicros ?? 0,
        model: record.cloudModel ?? "on-device",
        provider: parsed.lane,
        cacheStatus: "bypass",
      };
      if (outcome.status === "degraded") {
        return { status: "degraded", value: answer, degraded: outcome.degraded };
      }
      return ok(answer);
    },

    async tool() {
      return err(
        makeError({
          class: "validation",
          code: "ai.no_tools",
          userMessage: "This product does not use tools.",
          operatorDetail: "createAiPort: tool call refused",
          retryable: false,
        }),
      );
    },
  };
}
