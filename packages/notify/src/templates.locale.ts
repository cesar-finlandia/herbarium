import { ok, err, makeError } from '@fp/kernel';
import type { Result, Locale } from '@fp/kernel';

export interface TemplateLocaleEntry {
  version: number;
  subjectTmpl: string;
  htmlTmpl: string;
  textTmpl: string;
}

const TEMPLATE_KNOWN_IDS: readonly string[] = ['run_checkpoint', 'run_complete', 'billing_failure', 'quota_warning', 'quota_approach', 'quota_exceeded', 'margin_negative', 'dunning_entered', 'security_alert', 'data_deletion_confirm', 'data_export_ready', 'engagement_update', 'product_change', 'marketing_optin'];

function esOverlay(subjectTmpl: string, htmlTmpl: string, textTmpl: string): { subjectTmpl: string; htmlTmpl: string; textTmpl: string } {
  return { subjectTmpl: subjectTmpl.replace('Run', 'Ejecución'), htmlTmpl: htmlTmpl.replace('Run', 'Ejecución'), textTmpl: textTmpl.replace('Run', 'Ejecución') };
}

export const TEMPLATE_LOCALES: Record<string, Partial<Record<Locale, TemplateLocaleEntry>>> = {
  run_checkpoint: { 'es-PE': { version: 1, ...esOverlay('Action required: ${checkpointLabel} for run ${runId}', '<div>Action required: ${checkpointLabel} for run ${runId}</div>', 'Action required: ${checkpointLabel} for run ${runId}') } },
  run_complete: { 'es-PE': { version: 1, ...esOverlay('Run ${runId} ${status}', '<div>Run ${runId} ${status}</div>', 'Run ${runId} ${status}') } },
  billing_failure: { 'es-PE': { version: 1, subjectTmpl: 'Pago fallido', htmlTmpl: '<div>Pago fallido</div>', textTmpl: 'Pago fallido' } },
  quota_warning: { 'es-PE': { version: 1, subjectTmpl: 'Cuota en uso', htmlTmpl: '<div>Cuota en uso</div>', textTmpl: 'Cuota en uso' } },
  quota_approach: { 'es-PE': { version: 1, subjectTmpl: 'Acercándose al límite', htmlTmpl: '<div>Acercándose al límite</div>', textTmpl: 'Acercándose al límite' } },
  quota_exceeded: { 'es-PE': { version: 1, subjectTmpl: 'Límite agotado', htmlTmpl: '<div>Límite agotado</div>', textTmpl: 'Límite agotado' } },
  margin_negative: { 'es-PE': { version: 1, subjectTmpl: 'Margen negativo', htmlTmpl: '<div>Margen negativo</div>', textTmpl: 'Margen negativo' } },
  dunning_entered: { 'es-PE': { version: 1, subjectTmpl: 'Pago pendiente', htmlTmpl: '<div>Pago pendiente</div>', textTmpl: 'Pago pendiente' } },
  security_alert: { 'es-PE': { version: 1, subjectTmpl: 'Aviso de seguridad', htmlTmpl: '<div>Aviso de seguridad</div>', textTmpl: 'Aviso de seguridad' } },
  data_deletion_confirm: { 'es-PE': { version: 1, subjectTmpl: 'Eliminación confirmada', htmlTmpl: '<div>Eliminación confirmada</div>', textTmpl: 'Eliminación confirmada' } },
  data_export_ready: { 'es-PE': { version: 1, subjectTmpl: 'Exportación lista', htmlTmpl: '<div>Exportación lista</div>', textTmpl: 'Exportación lista' } },
  engagement_update: { 'es-PE': { version: 1, subjectTmpl: 'Actualización', htmlTmpl: '<div>Actualización</div>', textTmpl: 'Actualización' } },
  product_change: { 'es-PE': { version: 1, subjectTmpl: 'Cambios', htmlTmpl: '<div>Cambios</div>', textTmpl: 'Cambios' } },
  marketing_optin: { 'es-PE': { version: 1, subjectTmpl: '${headline}', htmlTmpl: '<div>${headline}</div>', textTmpl: '${headline}' } },
};

const EN_FALLBACK: Record<string, TemplateLocaleEntry> = {
  run_checkpoint: { version: 1, subjectTmpl: 'Action required: ${checkpointLabel} for run ${runId}', htmlTmpl: '<div>Action required</div>', textTmpl: 'Action required' },
  run_complete: { version: 1, subjectTmpl: 'Run ${runId} ${status}', htmlTmpl: '<div>Run ${runId} ${status}</div>', textTmpl: 'Run ${runId} ${status}' },
  billing_failure: { version: 1, subjectTmpl: 'Payment failed', htmlTmpl: '<div>Payment failed</div>', textTmpl: 'Payment failed' },
  quota_warning: { version: 1, subjectTmpl: 'Quota used', htmlTmpl: '<div>Quota used</div>', textTmpl: 'Quota used' },
  quota_approach: { version: 1, subjectTmpl: 'Approaching limit', htmlTmpl: '<div>Approaching limit</div>', textTmpl: 'Approaching limit' },
  quota_exceeded: { version: 1, subjectTmpl: 'Limit exhausted', htmlTmpl: '<div>Limit exhausted</div>', textTmpl: 'Limit exhausted' },
  margin_negative: { version: 1, subjectTmpl: 'Negative margin', htmlTmpl: '<div>Negative margin</div>', textTmpl: 'Negative margin' },
  dunning_entered: { version: 1, subjectTmpl: 'Payment failed', htmlTmpl: '<div>Payment failed</div>', textTmpl: 'Payment failed' },
  security_alert: { version: 1, subjectTmpl: 'Security notice', htmlTmpl: '<div>Security notice</div>', textTmpl: 'Security notice' },
  data_deletion_confirm: { version: 1, subjectTmpl: 'Deletion confirmed', htmlTmpl: '<div>Deletion confirmed</div>', textTmpl: 'Deletion confirmed' },
  data_export_ready: { version: 1, subjectTmpl: 'Export ready', htmlTmpl: '<div>Export ready</div>', textTmpl: 'Export ready' },
  engagement_update: { version: 1, subjectTmpl: 'Update', htmlTmpl: '<div>Update</div>', textTmpl: 'Update' },
  product_change: { version: 1, subjectTmpl: 'Changes', htmlTmpl: '<div>Changes</div>', textTmpl: 'Changes' },
  marketing_optin: { version: 1, subjectTmpl: '${headline}', htmlTmpl: '<div>${headline}</div>', textTmpl: '${headline}' },
};

export function resolveTemplateLocale(templateId: string, requestedLocale: unknown): Result<{ entry: TemplateLocaleEntry; usedLocale: Locale; fellBack: boolean; requestedLocale: Locale }> {
  if (!TEMPLATE_KNOWN_IDS.includes(templateId)) {
    return err(makeError({ class: 'validation', code: 'notify.unknown_template', userMessage: 'Unknown template.', operatorDetail: `unknown template ${templateId}`, retryable: false }));
  }
  const known = requestedLocale === 'es-PE' || requestedLocale === 'en-US';
  const requested: Locale = known ? (requestedLocale as Locale) : 'en-US';
  const overlay = known ? TEMPLATE_LOCALES[templateId]?.[requested] : undefined;
  if (overlay) return ok({ entry: overlay, usedLocale: requested, fellBack: false, requestedLocale: requested });
  const base = EN_FALLBACK[templateId] as TemplateLocaleEntry;
  return ok({ entry: { version: base.version, subjectTmpl: base.subjectTmpl, htmlTmpl: base.htmlTmpl, textTmpl: base.textTmpl }, usedLocale: 'en-US', fellBack: true, requestedLocale: requested });
}
