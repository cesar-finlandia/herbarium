// @fp/notify whatsapp/providers/meta — the WhatsApp Cloud API adapter (`CLI-17`, `CLI-18`).
//
// One file, one vendor, `fetch` and `node:crypto` only. It satisfies the `WhatsAppProvider`
// interface that `channel.ts` already consumes, which is why adding it turns the clinic's number
// on without touching the consent gate, the idempotency lookup, the marketing throttle or the
// metering — all of which already exist one layer above and now simply have a provider to call.
//
// Nothing here decides whether a message may be sent. That decision lives in `channel.ts` and in
// the consent resolver, below the call site, and this adapter is reached only after it is made.

import * as crypto from 'node:crypto';
import { ok, err, makeError } from '@fp/kernel';
import type { Result, Locale, Clock } from '@fp/kernel';
import type { WhatsAppProvider, WhatsAppSendReceipt } from '../provider.js';
import type { WhatsAppTemplateSend, WhatsAppSessionSend } from '../templates.js';
import type { WhatsAppTemplateStatus } from '../registry.js';
import type { WhatsAppNumberHealth } from '../health.js';

export interface MetaWhatsAppConfig {
  /** A system-user access token with `whatsapp_business_messaging`. Never logged. */
  accessToken: string;
  /** The Cloud API id of the clinic's sending number. Not the phone number itself. */
  phoneNumberId: string;
  /** The WhatsApp Business Account id, used only by `templateStatus` and `numberHealth`. */
  wabaId: string;
  /** Pinned Graph API version, e.g. `'v21.0'`. */
  graphVersion: string;
  /** The app secret used to verify `X-Hub-Signature-256`. Never sent anywhere. */
  appSecret: string;
  /** Injected in tests. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /** Injected in tests. Defaults to the system clock. */
  clock?: Clock;
}

/** One inbound text message, normalised out of Meta's nested webhook envelope. */
export interface MetaInboundMessage {
  /** Meta's `messages[].id`. The exactly-once key (`CLI-18`). */
  providerMessageId: string;
  /** The sender, normalised to `+` plus digits. */
  fromE164: string;
  /** Meta's `metadata.phone_number_id` — which of the platform's numbers was written to. */
  toPhoneNumberId: string;
  /** The message body, or `''` for a non-text message. */
  text: string;
  /** Meta's `messages[].timestamp` (unix seconds) as an ISO-8601 UTC string. */
  timestampIso: string;
  /** `'text'` for a text message; `'unsupported'` for every other type. */
  kind: 'text' | 'unsupported';
}

/** Graph API base, built from the pinned version. Exported so the test can assert the URL. */
export function metaGraphUrl(graphVersion: string, path: string): string {
  return `https://graph.facebook.com/${graphVersion}/${path}`;
}

/**
 * Verify Meta's `X-Hub-Signature-256` header in constant time.
 *
 * `rawBody` must be the exact request body text, before any parse. `headerValue` is the whole
 * header including the `sha256=` prefix. Returns `false` for a `null`, empty, malformed or
 * wrong-length header rather than throwing, so a malformed header and a wrong signature take the
 * same code path and reveal nothing by timing.
 */
export function verifyMetaWebhookSignature(
  rawBody: string,
  headerValue: string | null,
  appSecret: string,
): boolean {
  if (headerValue === null || headerValue === '' || !headerValue.startsWith('sha256=')) return false;
  const provided = headerValue.slice(7);
  if (provided.length !== 64 || /^[0-9a-f]{64}$/.test(provided) === false) return false;
  const expected = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}

/**
 * Normalise Meta's webhook envelope into zero or more messages.
 *
 * Returns `[]` for a status-update callback, an unrecognised shape, a `null`, or anything that
 * throws while being walked. Never throws. A webhook Meta changes the shape of must degrade to
 * "no messages", not to a 500 that triggers a week of retries.
 */
export function parseMetaInboundWebhook(body: unknown): MetaInboundMessage[] {
  try {
    if (body === null || typeof body !== 'object') return [];
    const root = body as Record<string, unknown>;
    if (root['object'] !== 'whatsapp_business_account') return [];
    if (!Array.isArray(root['entry'])) return [];
    const out: MetaInboundMessage[] = [];
    for (const entry of root['entry'] as unknown[]) {
      if (entry === null || typeof entry !== 'object') continue;
      const changes = (entry as Record<string, unknown>)['changes'];
      if (!Array.isArray(changes)) continue;
      for (const change of changes as unknown[]) {
        if (change === null || typeof change !== 'object') continue;
        const changeRec = change as Record<string, unknown>;
        if (changeRec['field'] !== 'messages') continue;
        const value = changeRec['value'];
        if (value === null || typeof value !== 'object') continue;
        const valueRec = value as Record<string, unknown>;
        const metadata = valueRec['metadata'];
        const phoneNumberId =
          metadata !== null && typeof metadata === 'object'
            ? String((metadata as Record<string, unknown>)['phone_number_id'] ?? '')
            : '';
        if (phoneNumberId === '') continue;
        const messages = valueRec['messages'];
        if (!Array.isArray(messages)) continue;
        for (const m of messages as unknown[]) {
          if (m === null || typeof m !== 'object') continue;
          const msg = m as Record<string, unknown>;
          const id = String(msg['id'] ?? '');
          if (id === '') continue;
          const rawFrom = String(msg['from'] ?? '');
          if (rawFrom === '') continue;
          const from = rawFrom.startsWith('+') ? rawFrom : '+' + rawFrom;
          const ts = Number(msg['timestamp']);
          const timestampIso = Number.isFinite(ts) ? new Date(ts * 1000).toISOString() : new Date(0).toISOString();
          const textPart = msg['text'];
          if (
            msg['type'] === 'text' &&
            textPart !== null &&
            typeof textPart === 'object' &&
            typeof (textPart as Record<string, unknown>)['body'] === 'string'
          ) {
            out.push({
              providerMessageId: id,
              fromE164: from,
              toPhoneNumberId: phoneNumberId,
              text: String((textPart as Record<string, unknown>)['body']).slice(0, 4096),
              timestampIso,
              kind: 'text',
            });
          } else {
            out.push({ providerMessageId: id, fromE164: from, toPhoneNumberId: phoneNumberId, text: '', timestampIso, kind: 'unsupported' });
          }
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

interface GraphResponse {
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
}

function fetchOf(cfg: MetaWhatsAppConfig): (url: string, init: Record<string, unknown>) => Promise<GraphResponse> {
  const impl = cfg.fetchImpl ?? fetch;
  return (url, init) => (impl as (u: string, i: unknown) => Promise<GraphResponse>)(url, init);
}

function nowIso(cfg: MetaWhatsAppConfig): string {
  try {
    if (cfg.clock !== undefined) return cfg.clock.now().toISOString();
  } catch {
    /* fall through to the system clock */
  }
  return new Date().toISOString();
}

function upstreamError(status: number, detail: string, retryable: boolean) {
  return err(
    makeError({
      class: retryable ? 'rate_limited' : 'upstream_unavailable',
      code: retryable ? 'notify.whatsapp_upstream_busy' : 'notify.whatsapp_rejected',
      userMessage: 'No pudimos enviar el mensaje ahora.',
      operatorDetail: 'meta ' + status + ' ' + detail,
      retryable,
    }),
  );
}

async function postMessage(
  cfg: MetaWhatsAppConfig,
  payload: Record<string, unknown>,
): Promise<Result<{ providerMessageId: string }>> {
  const url = metaGraphUrl(cfg.graphVersion, cfg.phoneNumberId + '/messages');
  const doFetch = fetchOf(cfg);
  let res: GraphResponse;
  try {
    res = await doFetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + cfg.accessToken, 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    return err(
      makeError({
        class: 'upstream_unavailable',
        code: 'notify.whatsapp_rejected',
        userMessage: 'No pudimos enviar el mensaje ahora.',
        operatorDetail: 'meta fetch threw ' + String((e as { message?: unknown })?.message ?? e).slice(0, 300),
        retryable: true,
      }),
    );
  }
  if (res.status === 429 || res.status >= 500) {
    const detail = await res.text().catch(() => '');
    return upstreamError(res.status, detail.slice(0, 300), true);
  }
  if (res.status >= 400) {
    const detail = await res.text().catch(() => '');
    return upstreamError(res.status, detail.slice(0, 300), false);
  }
  const json = (await res.json().catch(() => null)) as { messages?: { id?: unknown }[] } | null;
  const providerMessageId = json !== null && Array.isArray(json.messages) ? String(json.messages[0]?.id ?? '') : '';
  if (providerMessageId === '') {
    return err(
      makeError({
        class: 'upstream_unavailable',
        code: 'notify.whatsapp_no_message_id',
        userMessage: 'No pudimos enviar el mensaje ahora.',
        operatorDetail: 'meta 200 without messages[0].id',
        retryable: false,
      }),
    );
  }
  return ok({ providerMessageId });
}

function digitsOnly(e164: string): string {
  return e164.startsWith('+') ? e164.slice(1) : e164;
}

/** Build the adapter. Constructs no connection; every call is one `fetch`. */
export function metaCloudWhatsAppProvider(cfg: MetaWhatsAppConfig): WhatsAppProvider {
  async function sendSessionMessage(req: WhatsAppSessionSend): Promise<Result<WhatsAppSendReceipt>> {
    const sent = await postMessage(cfg, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: digitsOnly(req.toE164),
      type: 'text',
      text: { preview_url: false, body: req.body },
    });
    if (sent.status !== 'ok') return sent as unknown as Result<WhatsAppSendReceipt>;
    return ok({
      providerMessageId: sent.value.providerMessageId,
      category: 'service',
      billableUnits: 1,
      costMicros: 0,
      acceptedAt: nowIso(cfg),
    });
  }

  async function sendTemplate(req: WhatsAppTemplateSend): Promise<Result<WhatsAppSendReceipt>> {
    const keys = Object.keys(req.variables ?? {}).sort();
    const sent = await postMessage(cfg, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: digitsOnly(req.toE164),
      type: 'template',
      template: {
        name: req.templateName,
        language: { code: req.templateLocale },
        components: [{ type: 'body', parameters: keys.map((k) => ({ type: 'text', text: String(req.variables[k]) })) }],
      },
    });
    if (sent.status !== 'ok') return sent as unknown as Result<WhatsAppSendReceipt>;
    return ok({
      providerMessageId: sent.value.providerMessageId,
      category: 'utility',
      billableUnits: 1,
      costMicros: 500,
      acceptedAt: nowIso(cfg),
    });
  }

  async function templateStatus(name: string, locale: Locale): Promise<Result<WhatsAppTemplateStatus>> {
    const url = metaGraphUrl(cfg.graphVersion, cfg.wabaId + '/message_templates?name=' + encodeURIComponent(name));
    let res: GraphResponse;
    try {
      res = await fetchOf(cfg)(url, { headers: { authorization: 'Bearer ' + cfg.accessToken } });
    } catch {
      return ok('unknown');
    }
    if (res.status !== 200) return ok('unknown');
    const json = (await res.json().catch(() => null)) as { data?: { language?: unknown; status?: unknown }[] } | null;
    const entry = json !== null && Array.isArray(json.data) ? json.data.find((e) => e?.language === locale) : undefined;
    const status = String(entry?.status ?? '');
    const mapped: WhatsAppTemplateStatus =
      status === 'APPROVED' ? 'approved' : status === 'REJECTED' ? 'rejected' : status === 'PENDING' ? 'pending' : 'unknown';
    return ok(mapped);
  }

  async function numberHealth(numberId: string): Promise<Result<WhatsAppNumberHealth>> {
    const fallback: WhatsAppNumberHealth = {
      numberId,
      qualityRating: 'unknown',
      messagingLimitTier: 'standard',
      throughputPerSecond: 10,
      blocked: false,
      checkedAt: nowIso(cfg),
    };
    const url = metaGraphUrl(cfg.graphVersion, numberId + '?fields=quality_rating,messaging_limit_tier,throughput');
    let res: GraphResponse;
    try {
      res = await fetchOf(cfg)(url, { headers: { authorization: 'Bearer ' + cfg.accessToken } });
    } catch {
      return ok(fallback);
    }
    if (res.status !== 200) return ok(fallback);
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (json === null) return ok(fallback);
    const quality = String(json['quality_rating'] ?? '');
    const qualityRating: WhatsAppNumberHealth['qualityRating'] =
      quality === 'GREEN' ? 'green' : quality === 'YELLOW' ? 'yellow' : quality === 'RED' ? 'red' : 'unknown';
    const tier = json['messaging_limit_tier'];
    const throughput = json['throughput'];
    const throughputPerSecond =
      throughput !== null && typeof throughput === 'object' && Number.isFinite((throughput as Record<string, unknown>)['level'])
        ? Number((throughput as Record<string, unknown>)['level'])
        : 10;
    return ok({
      numberId,
      qualityRating,
      messagingLimitTier: typeof tier === 'string' && tier.length > 0 ? tier : 'standard',
      throughputPerSecond,
      blocked: quality === 'RED',
      checkedAt: nowIso(cfg),
    });
  }

  const provider: WhatsAppProvider = { sendTemplate, sendSessionMessage, templateStatus, numberHealth };
  return provider;
}
