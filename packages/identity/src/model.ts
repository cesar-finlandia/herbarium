// @fp/identity model — contracts #18 #19 #20
import { z } from 'zod';
import type { TenantId, PrincipalId } from '@fp/kernel';

export const principalIdRegex = /^[a-z0-9][a-z0-9_-]{2,63}$/;

export const roleSchema = z.enum(['owner', 'admin', 'member', 'viewer']);
export type Role = z.infer<typeof roleSchema>;

export const principalSchema = z.object({
  principalId: z.string().regex(principalIdRegex),
  kind: z.enum(['user', 'api_key', 'service', 'visitor']),
  displayName: z.string().min(1).max(128),
  email: z.string().regex(/^[^@]+@[^@]+\.[^@]+$/).optional(),
  authMethod: z.enum(['password', 'passwordless', 'social', 'api_key', 'anonymous']),
  status: z.enum(['active', 'suspended']),
});
export type Principal = z.infer<typeof principalSchema>;

export const tenantKindSchema = z.enum(['customer', 'client', 'visitor', 'internal']);
export const tenantStatusSchema = z.enum(['active', 'past_due', 'restricted', 'cancelled', 'deleting']);
export const deletionStateSchema = z.enum(['none', 'requested', 'grace', 'deleting', 'verified']);
export const residencySchema = z.enum(['eu', 'us', 'unspecified']);

export const tenantSchema = z.object({
  tenantId: z.string().regex(principalIdRegex),
  kind: tenantKindSchema,
  name: z.string().min(1).max(128),
  status: tenantStatusSchema,
  createdAt: z.string().datetime(),
  deletionState: deletionStateSchema,
  residency: residencySchema,
});
export type Tenant = z.infer<typeof tenantSchema>;

export const membershipSchema = z.object({
  principalId: z.string().regex(principalIdRegex),
  tenantId: z.string().regex(principalIdRegex),
  role: roleSchema,
  grantedBy: z.string().regex(principalIdRegex),
  grantedAt: z.string().datetime(),
});
export type Membership = z.infer<typeof membershipSchema>;
