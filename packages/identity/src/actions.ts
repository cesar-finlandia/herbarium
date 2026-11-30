import { z } from 'zod';
import type { Role } from './model.js';

export const ACTION_LIST = [
  'run.create',
  'run.read',
  'run.cancel',
  'run.replay',
  'config.read',
  'config.write',
  'billing.read',
  'billing.write',
  'member.read',
  'member.write',
  'apikey.read',
  'apikey.write',
  'data.export',
  'data.delete',
  'product.read',
  'admin.tenant.write',
  'admin.control.write',
  'admin.impersonate',
] as const;

export type Action = (typeof ACTION_LIST)[number];

export const actionSchema = z.enum(ACTION_LIST);

export const ROLE_LIST = ['owner', 'admin', 'member', 'viewer'] as const;

export const ROLE_PERMISSIONS = {
  owner: [...ACTION_LIST],
  admin: ACTION_LIST.filter((a) => a !== 'admin.control.write' && a !== 'admin.impersonate'),
  member: ['run.create', 'run.read', 'run.cancel', 'config.read', 'billing.read', 'member.read', 'apikey.read', 'product.read'] as const,
  viewer: ['run.read', 'config.read', 'billing.read', 'member.read', 'product.read'] as const,
} as const satisfies Readonly<Record<Role, readonly Action[]>>;
