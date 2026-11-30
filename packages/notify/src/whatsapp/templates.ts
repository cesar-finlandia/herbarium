import type { TenantId, CorrelationSet, Locale } from '@fp/kernel';

export type WhatsAppTemplateCategory = 'utility' | 'marketing' | 'authentication' | 'service';

export interface WhatsAppTemplateDescriptor {
  name: string;
  locale: Locale;
  category: WhatsAppTemplateCategory;
  variables: string[];
  bodyPreview: string;
}

export interface WhatsAppTemplateSend {
  tenantId: TenantId;
  numberId: string;
  toE164: string;
  templateName: string;
  templateLocale: Locale;
  variables: Record<string, string>;
  idempotencyKey: string;
  subjectRef: string;
  correlation: CorrelationSet;
}

export interface WhatsAppSessionSend {
  tenantId: TenantId;
  numberId: string;
  toE164: string;
  body: string;
  idempotencyKey: string;
  subjectRef: string;
  correlation: CorrelationSet;
}
