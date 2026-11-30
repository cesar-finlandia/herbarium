import { ok, err, makeError } from '@fp/kernel';
import type { Result, Locale } from '@fp/kernel';
import type { PlatformStore } from '@fp/data';
import type { WhatsAppTemplateDescriptor } from './templates.js';

export type WhatsAppTemplateStatus = 'approved' | 'pending' | 'rejected' | 'disabled' | 'unknown';

const NAME_REGEX = /^[a-z][a-z0-9_]{2,63}$/;
const VAR_REGEX = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;

export async function registerTemplate(store: PlatformStore, desc: WhatsAppTemplateDescriptor): Promise<Result<void>> {
  if (!NAME_REGEX.test(desc.name)) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_template_name', userMessage: 'Unknown WhatsApp template.', operatorDetail: `name ${desc.name}`, retryable: false }));
  }
  if (desc.locale !== 'es-PE' && desc.locale !== 'en-US') {
    return err(makeError({ class: 'validation', code: 'notify.invalid_template_locale', userMessage: 'Unknown WhatsApp template.', operatorDetail: `locale ${String(desc.locale)}`, retryable: false }));
  }
  if (!['utility', 'marketing', 'authentication', 'service'].includes(desc.category)) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_template_category', userMessage: 'Unknown WhatsApp template.', operatorDetail: 'category', retryable: false }));
  }
  if (!Array.isArray(desc.variables) || desc.variables.length > 16) {
    return err(makeError({ class: 'validation', code: 'notify.invalid_template_vars', userMessage: 'Unknown WhatsApp template.', operatorDetail: 'variables length', retryable: false }));
  }
  const seen = new Set<string>();
  for (const v of desc.variables) {
    if (!VAR_REGEX.test(v) || seen.has(v)) {
      return err(makeError({ class: 'validation', code: 'notify.invalid_template_vars', userMessage: 'Unknown WhatsApp template.', operatorDetail: `var ${v}`, retryable: false }));
    }
    seen.add(v);
  }
  const res = await store.query('INSERT INTO whatsapp_templates (name, locale, category, variables, body_preview) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (name, locale) DO UPDATE SET category=$3, variables=$4, body_preview=$5', [desc.name, desc.locale, desc.category, JSON.stringify(desc.variables), desc.bodyPreview]);
  if (res.status === 'error') return err(res.error);
  return ok(undefined);
}

export async function resolveTemplate(store: PlatformStore, name: string, locale: Locale): Promise<Result<WhatsAppTemplateDescriptor>> {
  const res = await store.query<Record<string, unknown>>('SELECT name, locale, category, variables, body_preview FROM whatsapp_templates WHERE name=$1 AND locale=$2', [name, locale]);
  if (res.status === 'error') return err(res.error);
  const row = res.value[0];
  if (!row) {
    return err(makeError({ class: 'validation', code: 'notify.unknown_whatsapp_template', userMessage: 'Unknown WhatsApp template.', operatorDetail: `template ${name} ${locale}`, retryable: false }));
  }
  let variables: string[] = [];
  try {
    const raw = row.variables as unknown;
    variables = typeof raw === 'string' ? (JSON.parse(raw) as string[]) : (raw as string[]);
  } catch { variables = []; }
  return ok({ name: String(row.name), locale: String(row.locale) as Locale, category: String(row.category) as WhatsAppTemplateDescriptor['category'], variables, bodyPreview: String(row.body_preview) });
}

export function validateVariables(desc: WhatsAppTemplateDescriptor, vars: Record<string, string>): Result<void> {
  for (const key of desc.variables) {
    const v = vars[key];
    if (v === undefined || v === '') {
      return err(makeError({ class: 'validation', code: 'notify.whatsapp_missing_variable', userMessage: 'Missing WhatsApp template variable.', operatorDetail: `missing ${key}`, retryable: false }));
    }
  }
  return ok(undefined);
}
