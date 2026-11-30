// @fp/contract context — ports declared here, implemented by RUN/AIG/DAT/OBS (D-BND-08). Do not implement them here.
/** Ports declared once here per D-BND-08. Implementors: RUN implements StepRunner/EmitPort/BudgetPort/HumanPort, AIG implements AiPort, DAT implements DbPort/FilesPort, OBS implements LogPort/SpanPort. Consumers import the type, never redeclare. CON-N3: no port method accepts a tenantId parameter; the context is bound to one tenant and cannot address another. */
import { z } from "zod";
import type { TenantId, RunId, ProductId, CapabilityId, CorrelationSet, DegradedInfo, Result, ArtifactId } from "@fp/kernel";
import type { RetentionClass, ArtifactReference } from "./entities.js";

export interface StepRunner {
  run<T>(name: string, opts: StepOptions, fn: () => Promise<Result<T>>): Promise<Result<T>>;
}

export interface StepOptions {
  retry: { attempts: number; backoffMs: number };
  timeoutMs: number;
  idempotencyKey?: string;
  cacheable?: boolean;
}

export interface SpeechRequest { role: string; text: string; voice: string; pace: number; pitch: number; style: string; direction?: string; cacheable?: boolean }
export interface SpeechResult { bytes: Uint8Array; contentType: string; timings?: { word: string; startMs: number; endMs: number }[]; costMicros: number; provider: string; model: string; cacheStatus: "hit" | "miss" | "bypass" }
export interface ImageRequest { role: string; prompt: string; width: number; height: number; cacheable?: boolean }
export interface ImageResult { bytes: Uint8Array; contentType: string; costMicros: number; provider: string; model: string; cacheStatus: "hit" | "miss" | "bypass" }

export interface VideoCapabilityRequest { role: string }
export interface VideoModelCapability { id: string; minSeconds: number; maxSeconds: number; aspects: string[]; resolutions: string[]; audio: boolean; imageToVideo: boolean; seed: boolean; pricePerSecondMicros: number; maxCandidates: number }
export interface VideoCapability { provider: string; reachable: boolean; models: VideoModelCapability[]; checkedAt: string }
export interface VideoStartRequest { role: string; prompt: string; negativePrompt?: string; seconds: number; aspect: string; resolution: string; audio: boolean; seed?: number; candidates: number; maxCostMicros: number; image?: { bytes: Uint8Array; contentType: string } }
export interface VideoStartResult { handle: string; provider: string; model: string; reservedMicros: number }
export type VideoFailureKind = "safety" | "quota" | "timeout" | "other";
export interface VideoPollResult { state: "running" | "done" | "failed" | "cancelled"; failure?: { kind: VideoFailureKind; reason: string }; candidates: { index: number; contentType: string }[]; bookedMicros: number; provider: string; model: string }
export interface VideoFetchResult { bytes: Uint8Array; contentType: string; provider: string; model: string }
export interface VideoPort {
  capability(req: VideoCapabilityRequest): Promise<Result<VideoCapability>>;
  start(req: VideoStartRequest): Promise<Result<VideoStartResult>>;
  poll(role: string, handle: string): Promise<Result<VideoPollResult>>;
  fetch(role: string, handle: string, index: number): Promise<Result<VideoFetchResult>>;
  cancel(role: string, handle: string): Promise<Result<{ cancelled: boolean }>>;
}

export interface AiPort {
  call(req: AiCallRequest): Promise<Result<AiCallResult>>;
  tool(req: ToolCallRequest): Promise<Result<ToolCallResult>>;
  speech?(req: SpeechRequest): Promise<Result<SpeechResult>>;
  video?: VideoPort;
  image?(req: ImageRequest): Promise<Result<ImageResult>>;
}

export interface AiAttachment {
  mimeType: string;
  data: string;
}

export interface AiCallRequest {
  role: string;
  instructions: string;
  untrusted: UntrustedInput[];
  attachments?: AiAttachment[];
  outputSchema?: z.ZodType<unknown>;
  maxOutputTokens?: number;
  cacheable?: boolean;
}

export interface UntrustedInput {
  label: string;
  content: string;
  source: "user_upload" | "fetched_document" | "tool_result" | "config_free_text";
}

export interface AiCallResult {
  text: string;
  parsed?: unknown;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
  model: string;
  provider: string;
  cacheStatus: "hit" | "miss" | "bypass";
  degraded?: DegradedInfo;
  /**
   * Outbound redaction tokens, when the policy is `tokenize`: `__RDX_PII_EMAIL_0__` -> the
   * original string. Present so a caller can restore real values into a tool's arguments AFTER
   * the model has answered, without the model ever having seen them.
   *
   * It is the caller's job to keep this out of anything it logs or returns to a browser.
   */
  redactionTokens?: Record<string, string>;
}

export interface ToolCallRequest {
  tool: "http_fetch" | "web_search";
  input: Record<string, unknown>;
  cacheable?: boolean;
}

export interface ToolCallResult {
  output: unknown;
  costMicros: number;
  degraded?: DegradedInfo;
}

export interface DbPort {
  insert(entity: string, row: Record<string, unknown>): Promise<Result<{ id: string }>>;
  select(entity: string, where: Record<string, unknown>, opts?: { limit?: number; offset?: number; orderBy?: string }): Promise<Result<Record<string, unknown>[]>>;
  update(entity: string, where: Record<string, unknown>, patch: Record<string, unknown>): Promise<Result<{ updated: number }>>;
  delete(entity: string, where: Record<string, unknown>): Promise<Result<{ deleted: number }>>;
}

export interface UploadSession { uploadId: string; key: string; partSizeBytes: number; partCount: number; expiresAt: string }
export interface UploadedPart { partNumber: number; etag: string; sizeBytes: number }
export interface RangeRead { bytes: Uint8Array; start: number; end: number; totalBytes: number; contentType: string }

export interface FilesPort {
  put(key: string, body: Uint8Array, meta: { contentType: string; retentionClass: RetentionClass }): Promise<Result<ArtifactReference>>;
  get(artifactId: ArtifactId): Promise<Result<Uint8Array>>;
  signedUrl(artifactId: ArtifactId, ttlSeconds: number): Promise<Result<string>>;
  list(prefix: string): Promise<Result<ArtifactReference[]>>;
  remove?(artifactId: ArtifactId): Promise<Result<{ removed: boolean }>>;
  beginUpload?(key: string, meta: { contentType: string; retentionClass: RetentionClass; sizeBytes: number; sha256: string }): Promise<Result<UploadSession>>;
  putPart?(uploadId: string, partNumber: number, body: Uint8Array): Promise<Result<UploadedPart>>;
  listParts?(uploadId: string): Promise<Result<{ session: UploadSession; parts: UploadedPart[] }>>;
  completeUpload?(uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<Result<ArtifactReference>>;
  abortUpload?(uploadId: string): Promise<Result<{ aborted: boolean }>>;
  getRange?(artifactId: ArtifactId, start: number, endInclusive: number): Promise<Result<RangeRead>>;
}

export interface EmitPort {
  progress(stepId: string, payload: unknown): Promise<void>;
  milestone(stepId: string, label: string, payload: unknown): Promise<void>;
}

export interface BudgetPort {
  remaining(): Promise<BudgetSnapshot>;
}

export interface BudgetSnapshot {
  costMicros: number;
  tokens: number;
  wallClockMs: number;
}

export interface LogPort {
  debug(msg: string, fields?: Record<string, unknown>): void;
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export interface SpanPort {
  start(name: string, attrs?: Record<string, unknown>): { end(attrs?: Record<string, unknown>): void };
}

export interface HumanPort {
  checkpoint<T>(req: HumanCheckpointRequest<T>): Promise<Result<T>>;
}

export interface HumanCheckpointRequest<T> {
  label: string;
  promptToHuman: string;
  decisionSchema: z.ZodType<T>;
  assigneeRole: "owner" | "admin" | "member";
  deadlineMs: number;
}

export interface ProductContext<C> {
  tenantId: TenantId;
  runId: RunId;
  productId: ProductId;
  capabilityId: CapabilityId;
  correlation: CorrelationSet;
  step: StepRunner;
  ai: AiPort;
  db: DbPort;
  files: FilesPort;
  emit: EmitPort;
  config: C;
  budget: BudgetPort;
  log: LogPort;
  span: SpanPort;
  human: HumanPort;
}

// DP-LL-CONTRACT (LLK-03): the context handed to deterministic capabilities. The ai port
// is absent at the type level only — there is no runtime check, because a handler typed
// DeterministicCapabilityHandler cannot name ctx.ai without a compile error.
export type DeterministicProductContext<C> = Omit<ProductContext<C>, "ai">;
