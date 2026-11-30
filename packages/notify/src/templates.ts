import { z } from 'zod';
import { ok, err, makeError } from '@fp/kernel';
import type { Result } from '@fp/kernel';
import { LOGIN_TEMPLATE_REGISTRY } from './templates.login.js';

export const TEMPLATE_IDS = [
  'run_checkpoint',
  'run_complete',
  'billing_failure',
  'quota_warning',
  'quota_approach',
  'quota_exceeded',
  'margin_negative',
  'dunning_entered',
  'security_alert',
  'data_deletion_confirm',
  'data_export_ready',
  'engagement_update',
  'product_change',
  'marketing_optin',
] as const;

export type TemplateId = typeof TEMPLATE_IDS[number];

export const TEMPLATE_REGISTRY: Record<TemplateId, { version: number; requiredVars: string[]; subjectTmpl: string; htmlTmpl: string; textTmpl: string; category: string }> = {
  run_checkpoint: {
    version: 1,
    requiredVars: ['runId', 'productSlug', 'checkpointLabel', 'deadlineAt'],
    subjectTmpl: 'Action required: ${checkpointLabel} for run ${runId}',
    htmlTmpl: '<div>Action required: ${checkpointLabel} for run ${runId} — product ${productSlug} deadline ${deadlineAt}</div>',
    textTmpl: 'Action required: ${checkpointLabel} for run ${runId} — product ${productSlug} deadline ${deadlineAt}',
    category: 'run_checkpoint',
  },
  run_complete: {
    version: 1,
    requiredVars: ['runId', 'productSlug', 'status', 'outputSummary'],
    subjectTmpl: 'Run ${runId} ${status}',
    htmlTmpl: '<div>Run ${runId} ${status} — product ${productSlug}: ${outputSummary}</div>',
    textTmpl: 'Run ${runId} ${status} — product ${productSlug}: ${outputSummary}',
    category: 'run_complete',
  },
  billing_failure: {
    version: 1,
    requiredVars: ['tenantName', 'chargeId', 'amountMinor', 'currency'],
    subjectTmpl: 'Payment failed for ${tenantName}',
    htmlTmpl: '<div>Payment failed for ${tenantName} — charge ${chargeId} amount ${amountMinor} ${currency}</div>',
    textTmpl: 'Payment failed for ${tenantName} — charge ${chargeId} amount ${amountMinor} ${currency}',
    category: 'billing_failure',
  },
  quota_warning: {
    version: 1,
    requiredVars: ['tenantName', 'dimension', 'usedPct'],
    subjectTmpl: 'Quota ${usedPct}% used',
    htmlTmpl: '<div>Quota ${usedPct}% used — tenant ${tenantName} dimension ${dimension}</div>',
    textTmpl: 'Quota ${usedPct}% used — tenant ${tenantName} dimension ${dimension}',
    category: 'quota',
  },
  // `BIL-09`: the approach notice arrives before enforcement bites. Same required
  // variables as `quota_warning` — the billing quota notifier always sends all three.
  quota_approach: {
    version: 1,
    requiredVars: ['tenantName', 'dimension', 'usedPct'],
    subjectTmpl: 'Approaching your ${dimension} limit (${usedPct}% used)',
    htmlTmpl: '<div>Approaching your ${dimension} limit — tenant ${tenantName} at ${usedPct}%</div>',
    textTmpl: 'Approaching your ${dimension} limit — tenant ${tenantName} at ${usedPct}%',
    category: 'quota',
  },
  // `BIL-09`: the exceeded notice, sent the moment the quota is exhausted.
  quota_exceeded: {
    version: 1,
    requiredVars: ['tenantName', 'dimension', 'usedPct'],
    subjectTmpl: 'Your ${dimension} limit is exhausted',
    htmlTmpl: '<div>Your ${dimension} limit is exhausted — tenant ${tenantName} at ${usedPct}%</div>',
    textTmpl: 'Your ${dimension} limit is exhausted — tenant ${tenantName} at ${usedPct}%',
    category: 'quota',
  },
  // `BIL-10`: the negative-margin alert. The billing margin computer sends tenantId,
  // period and marginMicros; all three are required.
  margin_negative: {
    version: 1,
    requiredVars: ['tenantId', 'period', 'marginMicros'],
    subjectTmpl: 'Negative margin for ${tenantId} in ${period}',
    htmlTmpl: '<div>Negative margin for ${tenantId} in ${period}: ${marginMicros} micros</div>',
    textTmpl: 'Negative margin for ${tenantId} in ${period}: ${marginMicros} micros',
    category: 'quota',
  },
  // `BIL-03`: dunning entered — payment failed, the grace window is running, nothing
  // was deleted. Same required variables as `billing_failure`, which the webhook
  // handler always sends alongside.
  dunning_entered: {
    version: 1,
    requiredVars: ['tenantName', 'chargeId', 'amountMinor', 'currency'],
    subjectTmpl: 'Payment failed — action needed',
    htmlTmpl: '<div>Payment failed — tenant ${tenantName} charge ${chargeId} amount ${amountMinor} ${currency}. Service continues during the grace period.</div>',
    textTmpl: 'Payment failed — tenant ${tenantName} charge ${chargeId} amount ${amountMinor} ${currency}. Service continues during the grace period.',
    category: 'billing_failure',
  },
  security_alert: {
    version: 1,
    requiredVars: ['tenantName', 'detail'],
    subjectTmpl: 'Security notice',
    htmlTmpl: '<div>Security notice — tenant ${tenantName}: ${detail}</div>',
    textTmpl: 'Security notice — tenant ${tenantName}: ${detail}',
    category: 'security',
  },
  data_deletion_confirm: {
    version: 1,
    requiredVars: ['tenantName', 'deletionId'],
    subjectTmpl: 'Data deletion confirmed',
    htmlTmpl: '<div>Data deletion confirmed — tenant ${tenantName} deletion ${deletionId}</div>',
    textTmpl: 'Data deletion confirmed — tenant ${tenantName} deletion ${deletionId}',
    category: 'data_deletion',
  },
  data_export_ready: {
    version: 1,
    requiredVars: ['tenantName', 'artifactId', 'expiresAt'],
    subjectTmpl: 'Your data export is ready',
    htmlTmpl: '<div>Your data export is ready — tenant ${tenantName} artifact ${artifactId} expires ${expiresAt}</div>',
    textTmpl: 'Your data export is ready — tenant ${tenantName} artifact ${artifactId} expires ${expiresAt}',
    category: 'data_deletion',
  },
  engagement_update: {
    version: 1,
    requiredVars: ['engagementId', 'message', 'leadTimeDays'],
    subjectTmpl: 'Update on engagement ${engagementId}',
    htmlTmpl: '<div>Update on engagement ${engagementId} — ${message} lead ${leadTimeDays} days</div>',
    textTmpl: 'Update on engagement ${engagementId} — ${message} lead ${leadTimeDays} days',
    category: 'engagement',
  },
  product_change: {
    version: 1,
    requiredVars: ['productSlug', 'changeSummary'],
    subjectTmpl: 'Changes to ${productSlug}',
    htmlTmpl: '<div>Changes to ${productSlug} — ${changeSummary}</div>',
    textTmpl: 'Changes to ${productSlug} — ${changeSummary}',
    category: 'product_change',
  },
  marketing_optin: {
    version: 1,
    requiredVars: ['headline', 'body'],
    subjectTmpl: '${headline}',
    htmlTmpl: '<div>${headline} — ${body}</div>',
    textTmpl: '${headline} — ${body}',
    category: 'marketing',
  },
};

/** Looks a template up in TEMPLATE_REGISTRY first, then in LOGIN_TEMPLATE_REGISTRY; undefined when neither has it. */
export function lookupTemplate(templateId: string): { version: number; requiredVars: string[]; subjectTmpl: string; htmlTmpl: string; textTmpl: string; category: string } | undefined {
  const base = (TEMPLATE_REGISTRY as Record<string, { version: number; requiredVars: string[]; subjectTmpl: string; htmlTmpl: string; textTmpl: string; category: string }>)[templateId];
  if (base !== undefined) return base;
  return (LOGIN_TEMPLATE_REGISTRY as Record<string, { version: number; requiredVars: string[]; subjectTmpl: string; htmlTmpl: string; textTmpl: string; category: string }>)[templateId];
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function render(
  templateId: string,
  templateVersion: number,
  variables: Record<string, unknown>,
  tenantBranding?: { logoUrl?: string; accentHex?: string },
): Result<{ subject: string; html: string; text: string }> {
  const entry = lookupTemplate(templateId);
  if (!entry) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.unknown_template',
        userMessage: 'Unknown template.',
        operatorDetail: `unknown template ${templateId}`,
        retryable: false,
      }),
    );
  }
  if (entry.version !== templateVersion) {
    return err(
      makeError({
        class: 'validation',
        code: 'notify.template_version_mismatch',
        userMessage: 'Template version mismatch.',
        operatorDetail: `expected ${entry.version} got ${templateVersion}`,
        retryable: false,
      }),
    );
  }
  for (const varName of entry.requiredVars) {
    const v = variables[varName];
    if (v === undefined || v === null || String(v).length === 0) {
      return err(
        makeError({
          class: 'validation',
          code: 'notify.missing_variable',
          userMessage: 'Missing template variable.',
          operatorDetail: `template ${templateId} requires ${varName}`,
          retryable: false,
        }),
      );
    }
  }
  // Locale handling: resolve per-locale subject/bodies with recorded fallback
  // (lazy import keeps the templates module cycle-free: templates.locale reads the
  // registry shape but must not pull templates.ts back in at module scope).
  let subjectTmpl = entry.subjectTmpl;
  let htmlTmpl = entry.htmlTmpl;
  let textTmpl = entry.textTmpl;
  // Only consult the locale overlay when the caller actually passed a locale;
  // otherwise keep the registry entry verbatim (existing sends have no locale key).
  const requestedLocale = (variables as Record<string, unknown>)['locale'];
  if (typeof requestedLocale === 'string') {
    try {
      const mod = require('./templates.locale.js') as typeof import('./templates.locale.js');
      const resolved = mod.resolveTemplateLocale(templateId, requestedLocale);
      if (resolved.status === 'ok') {
        subjectTmpl = resolved.value.entry.subjectTmpl;
        htmlTmpl = resolved.value.entry.htmlTmpl;
        textTmpl = resolved.value.entry.textTmpl;
      }
    } catch {
      subjectTmpl = entry.subjectTmpl;
    }
  }
  const interpolate = (tmpl: string, escapeForHtml: boolean): string => {
    return tmpl.replace(/\$\{([^}]+)\}/g, (_: string, k: string) => {
      const raw = variables[k];
      const str = String(raw ?? '');
      return escapeForHtml ? escapeHtml(str) : str;
    });
  };
  let subject = interpolate(subjectTmpl, false);
  let htmlBody = interpolate(htmlTmpl, true);
  let text = interpolate(textTmpl, false);
  // Branding header injection when logoUrl present
  if (tenantBranding?.logoUrl) {
    const accent = tenantBranding.accentHex ?? '#4f46e5';
    const header = `<div style="background:${escapeHtml(accent)};padding:12px"><img src="${escapeHtml(tenantBranding.logoUrl)}" alt="logo" height="40"/></div>`;
    htmlBody = header + htmlBody;
  }
  // Length validation with truncation
  const truncate = (s: string, limit: number): string => {
    if (s.length <= limit) return s;
    return s.slice(0, limit - 3) + '...';
  };
  subject = truncate(subject, 200);
  // Ensure at least 1 char after interpolation; truncate enforces upper bound, lower bound is already ensured by validation
  if (subject.length < 1) subject = '...';
  let html = truncate(htmlBody, 50000);
  if (html.length < 1) html = '...';
  text = truncate(text, 50000);
  if (text.length < 1) text = '...';
  // Final length checks: subject 1..200, html 1..50000, text 1..50000 guaranteed by truncate
  return ok({ subject, html, text });
}
