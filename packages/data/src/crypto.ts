// at rest: column encrypt via pgp_sym_encrypt(<col>, current_setting('app.encryption_key')) ; at transit: postgres ssl rejectUnauthorized, S3 tls:true
// secret handling: raw key never in DataConfig beyond ref, never log
// encryptionKeyRef is literal secret://fp/data-encryption-key pointing to AWS Secrets Manager or local infra/secrets/data-encryption-key.txt via env var DATA_ENCRYPTION_KEY
// pgcrypto notes in comment only — no code change to queries. At-rest uses pgp_sym_encrypt with key from current_setting('app.encryption_key')

import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { DataConfig } from './index.js';

export function getEncryptionKeyRef(cfg: DataConfig): string {
  return cfg.encryptionKeyRef;
}

export function getEncryptionKey(): Result<string> {
  const raw = process.env['DATA_ENCRYPTION_KEY'];
  if (typeof raw !== 'string' || raw.length < 32 || raw.length > 64) {
    return err(
      makeError({
        class: 'validation',
        code: 'data.encryption_key_missing',
        userMessage: 'Internal error.',
        operatorDetail: 'DATA_ENCRYPTION_KEY not set or invalid length 32..64',
        retryable: false,
      }),
    );
  }
  return ok(raw);
}

export const ROTATION_CMD =
  'pnpm --filter @fp/data rotate:encrypt --from-key-env DATA_ENCRYPTION_KEY --to-key-env DATA_ENCRYPTION_KEY_NEXT --batch-size 100';

export const NEVER_IN_FILE_MARKER = 'secret never in file';

// Rotation procedure Alg-12 steps 1-5:
// 1. Create new key version in secret store, e.g. DATA_ENCRYPTION_KEY_V2 with 64-char hex. Store at secret://fp/data-encryption-key (AWS Secrets Manager) or local infra/secrets/data-encryption-key.txt mounted via env var DATA_ENCRYPTION_KEY.
// 2. Set env var DATA_ENCRYPTION_KEY_NEXT to new key value, keep old key as DATA_ENCRYPTION_KEY.
// 3. Run script ROTATION_CMD literal: pnpm --filter @fp/data rotate:encrypt --from-key-env DATA_ENCRYPTION_KEY --to-key-env DATA_ENCRYPTION_KEY_NEXT --batch-size 100 — scans every encrypted column, does UPDATE <entity> SET <col>=pgp_sym_encrypt(pgp_sym_decrypt(<col>, $1), $2) WHERE <col> IS NOT NULL paginated (batch 100).
// 4. On success, promote DATA_ENCRYPTION_KEY_NEXT to DATA_ENCRYPTION_KEY in secret store (swap).
// 5. Insert audit event action:'secret.rotate' with target:{kind:'encryption_key', id:'data-encryption-key'}.
// Note: never store raw key in DataConfig beyond ref secret://fp/data-encryption-key, never log key material.
