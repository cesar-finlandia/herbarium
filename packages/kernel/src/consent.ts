// Shared shape lives in the lower layer so `DAT` and `NTF` both import it
// without forming `DAT → NTF`.
import type { TenantId } from './ids.js';
import type { Result } from './result.js';

export type ConsentPurpose = 'treatment' | 'service_reminder' | 'billing' | 'marketing';

export interface ConsentRecord {
  tenantId: TenantId;
  subjectRef: string;
  purpose: ConsentPurpose;
  granted: boolean;
  grantedAt?: string;
  source: 'intake_form' | 'whatsapp_optin' | 'web_form' | 'operator' | 'imported';
  evidenceRef?: string;
  revokedAt?: string;
}

export interface ConsentResolver {
  isGranted(tenantId: TenantId, subjectRef: string, purpose: ConsentPurpose): Promise<boolean>;
  revoke(tenantId: TenantId, subjectRef: string, purpose: ConsentPurpose, source: ConsentRecord['source']): Promise<Result<void>>;
}
