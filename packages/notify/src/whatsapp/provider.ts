import * as fs from 'node:fs';
import * as path from 'node:path';
import { ok } from '@fp/kernel';
import type { Result, Locale, Clock } from '@fp/kernel';
import type { WhatsAppTemplateSend, WhatsAppSessionSend, WhatsAppTemplateCategory } from './templates.js';
import type { WhatsAppTemplateStatus } from './registry.js';
import type { WhatsAppNumberHealth } from './health.js';

export interface WhatsAppSendReceipt {
  providerMessageId: string;
  category: WhatsAppTemplateCategory;
  billableUnits: number;
  costMicros: number;
  acceptedAt: string;
}

export interface WhatsAppProvider {
  sendTemplate(req: WhatsAppTemplateSend): Promise<Result<WhatsAppSendReceipt>>;
  sendSessionMessage(req: WhatsAppSessionSend): Promise<Result<WhatsAppSendReceipt>>;
  templateStatus(name: string, locale: Locale): Promise<Result<WhatsAppTemplateStatus>>;
  numberHealth(numberId: string): Promise<Result<WhatsAppNumberHealth>>;
}

export const WHATSAPP_FILE_SINK_DIR = '.local/whatsapp/';
export const WHATSAPP_RECEIPT_PREFIX = 'wa_';

function sinkPath(sinkDir: string, numberId: string, idempotencyKey: string): string {
  return path.join(sinkDir, `${numberId}_${idempotencyKey}.json`);
}

/**
 * @param sinkDir where reply JSON files land. Defaults to the CWD-relative
 * `WHATSAPP_FILE_SINK_DIR` (mirrors `createFileSinkEmailProvider(clock, mailDir)`);
 * pass an absolute directory when the reader lives in another CWD, as the E2E
 * harness does.
 */
export function createFileSinkWhatsAppProvider(clock?: Clock, sinkDir?: string): WhatsAppProvider {
  const dir = sinkDir ?? WHATSAPP_FILE_SINK_DIR;
  const now = () => (clock ? clock.now().toISOString() : new Date().toISOString());
  return {
    async sendTemplate(req: WhatsAppTemplateSend): Promise<Result<WhatsAppSendReceipt>> {
      const providerMessageId = `${WHATSAPP_RECEIPT_PREFIX}${req.numberId}_${req.idempotencyKey}`;
      const file = sinkPath(dir, req.numberId, req.idempotencyKey);
      try {
        if (fs.existsSync(file)) {
          const prev = JSON.parse(fs.readFileSync(file, 'utf8')) as { providerMessageId: string };
          return ok({ providerMessageId: prev.providerMessageId, category: 'utility', billableUnits: 1, costMicros: 500, acceptedAt: now() });
        }
      } catch {}
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
      const receipt = { providerMessageId, category: 'utility' as const, billableUnits: 1, costMicros: 500, acceptedAt: now() };
      try {
        fs.writeFileSync(file, JSON.stringify({ numberId: req.numberId, toE164: req.toE164, templateName: req.templateName, templateLocale: req.templateLocale, variables: req.variables, ...receipt }, null, 2), 'utf8');
      } catch {}
      return ok(receipt);
    },
    async sendSessionMessage(req: WhatsAppSessionSend): Promise<Result<WhatsAppSendReceipt>> {
      const providerMessageId = `${WHATSAPP_RECEIPT_PREFIX}${req.numberId}_${req.idempotencyKey}`;
      const file = sinkPath(dir, req.numberId, req.idempotencyKey);
      try {
        if (fs.existsSync(file)) {
          const prev = JSON.parse(fs.readFileSync(file, 'utf8')) as { providerMessageId: string };
          return ok({ providerMessageId: prev.providerMessageId, category: 'service', billableUnits: 1, costMicros: 500, acceptedAt: now() });
        }
      } catch {}
      try { fs.mkdirSync(dir, { recursive: true }); } catch {}
      const receipt = { providerMessageId, category: 'service' as const, billableUnits: 1, costMicros: 500, acceptedAt: now() };
      try {
        fs.writeFileSync(file, JSON.stringify({ numberId: req.numberId, toE164: req.toE164, body: req.body, ...receipt }, null, 2), 'utf8');
      } catch {}
      return ok(receipt);
    },
    async templateStatus(): Promise<Result<WhatsAppTemplateStatus>> {
      return ok('unknown');
    },
    async numberHealth(numberId: string): Promise<Result<WhatsAppNumberHealth>> {
      return ok({ numberId, qualityRating: 'unknown', messagingLimitTier: 'standard', throughputPerSecond: 10, blocked: false, checkedAt: now() });
    },
  };
}

export const fileSinkWhatsAppProvider: WhatsAppProvider = createFileSinkWhatsAppProvider();
