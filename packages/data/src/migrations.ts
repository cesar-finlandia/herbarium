// @fp/data migrations — forward-only expand/contract runner per DP-DATA §6 Alg-07
// Forward-only, no DOWN. Contract runs after 24h soak. Each SQL file first line must be `-- rollback: <recreate|re-add-column|no-op|manual>`; expand is additive pre-deploy, contract subtractive post-deploy. Never interpret rollback comment.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import postgres from 'postgres';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';
import type { Clock } from '@fp/kernel';
import { createPlatformStore } from './platform-store.js';

export interface MigrationReport { applied: string[]; skipped: string[]; phase: 'expand'|'contract' }
export const MIGRATIONS_DIR = 'packages/data/migrations';

const MIGRATION_NAME_RE = /^\d{3}_(expand|contract)_[a-z0-9_]+\.sql$/;

const chr39 = String.fromCharCode(39);

/**
 * Splits a migration file into executable statements.
 *
 * A naive `content.split(';')` is wrong: the DDL authored in the design plans carries
 * `--` comments that themselves contain semicolons, which would cut a statement in half.
 * This splitter tracks single-quoted string literals, dollar-quoted blocks and line
 * comments, and only treats a `;` outside all of them as a statement boundary.
 */
export function splitSqlStatements(content: string): string[] {
  const statements: string[] = [];
  let current = '';
  let i = 0;
  let inSingleQuote = false;
  let inLineComment = false;
  let dollarTag: string | null = null;
  while (i < content.length) {
    const ch = content[i] as string;
    const next = content[i + 1];
    if (inLineComment) {
      if (ch === '\n') { inLineComment = false; current += ch; }
      i += 1;
      continue;
    }
    if (dollarTag !== null) {
      if (content.startsWith(dollarTag, i)) { current += dollarTag; i += dollarTag.length; dollarTag = null; continue; }
      current += ch;
      i += 1;
      continue;
    }
    if (inSingleQuote) {
      current += ch;
      if (ch === chr39) { if (next === chr39) { current += chr39; i += 2; continue; } inSingleQuote = false; }
      i += 1;
      continue;
    }
    if (ch === '-' && next === '-') { inLineComment = true; i += 2; continue; }
    if (ch === chr39) { inSingleQuote = true; current += ch; i += 1; continue; }
    if (ch === '$') {
      const m = /^[$][A-Za-z_0-9]*[$]/.exec(content.slice(i));
      if (m !== null) { dollarTag = m[0]; current += dollarTag; i += dollarTag.length; continue; }
    }
    if (ch === ';') { statements.push(current.trim()); current = ''; i += 1; continue; }
    current += ch;
    i += 1;
  }
  const tail = current.trim();
  if (tail.length > 0) statements.push(tail);
  return statements.filter((stmt) => stmt.length > 0);
}

export const PRODUCTS_DIR = 'products';
const PRODUCT_MIGRATION_NAME_RE = /^\d{3}_[a-z0-9_]+\.sql$/;

/**
 * Every product's own migration set, in a stable order, keyed by repository path.
 *
 * `EntityDeclaration.migrationFiles` names files under `products/<slug>/migrations/`, and
 * the runner is the only thing that can apply them. A product whose table is never created
 * has a `DbPort` that fails on first use and an export that returns nothing — so the
 * migration set is part of the platform's expand phase, not a per-product chore.
 */
export function productMigrationFiles(): { key: string; abs: string }[] {
  let slugs: string[];
  try {
    slugs = fs.readdirSync(PRODUCTS_DIR).sort();
  } catch {
    return [];
  }
  const out: { key: string; abs: string }[] = [];
  for (const slug of slugs) {
    const dir = path.join(PRODUCTS_DIR, slug, 'migrations');
    let names: string[];
    try {
      if (!fs.statSync(dir).isDirectory()) continue;
      names = fs.readdirSync(dir).sort();
    } catch {
      continue;
    }
    for (const name of names) {
      if (!PRODUCT_MIGRATION_NAME_RE.test(name)) {
        // A migration file the runner cannot apply must be loud, never silent: a
        // mis-numbered file (e.g. four digits where the ledger convention requires
        // three) otherwise leaves the product's tables uncreated while every gate
        // stays green, and the first failure surfaces as a partial run in production.
        if (name.endsWith('.sql')) {
          try {
            console.warn(`data.migration_name_skipped: ${PRODUCTS_DIR}/${slug}/migrations/${name} does not match ${String(PRODUCT_MIGRATION_NAME_RE)} and will not be applied`);
          } catch {
            // logging must never break the runner
          }
        }
        continue;
      }
      out.push({ key: `${PRODUCTS_DIR}/${slug}/migrations/${name}`, abs: path.join(dir, name) });
    }
  }
  return out;
}

export async function migrate(pool: ReturnType<typeof postgres>, phase: 'expand'|'contract', clock: Clock): Promise<Result<MigrationReport>> {
  let files: string[];
  try {
    files = fs.readdirSync(MIGRATIONS_DIR).sort();
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'ENOENT') {
      files = [];
    } else {
      return err(
        makeError({
          class: 'internal',
          code: 'data.migration_failed',
          userMessage: 'Internal error.',
          operatorDetail: `migrate readdir failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: false,
          cause: e,
        }),
      );
    }
  }
  const filtered: { key: string; abs: string; platform: boolean }[] = files
    .filter((f) => f.includes('_' + phase + '_'))
    .sort()
    .map((f) => ({ key: f, abs: path.join(MIGRATIONS_DIR, f), platform: true }));
  // A product owns a migration set (`CON-05`), and nothing else in the platform applies it.
  // Product migrations are additive by construction — a product package declares the
  // tables its `EntityDeclaration`s name and never drops one — so they belong to the
  // expand phase, and are ledgered under their repository path so two products may both
  // ship a `001_init.sql`.
  if (phase === 'expand') {
    for (const file of productMigrationFiles()) {
      filtered.push({ key: file.key, abs: file.abs, platform: false });
    }
  }
  const store = createPlatformStore(pool);
  // The ledger is the runner's own bootstrap: it cannot be created by a migration file,
  // because the runner reads it before applying any file (DP-DATA §5.1.1).
  const ledgerRes = await store.query(
    `CREATE TABLE IF NOT EXISTS platform_migrations (
       filename TEXT PRIMARY KEY,
       phase TEXT NOT NULL,
       checksum_sha256 TEXT NOT NULL,
       applied_at TIMESTAMPTZ NOT NULL,
       applied_by TEXT NOT NULL
     )`,
    [],
  );
  if (ledgerRes.status === 'error') return ledgerRes as unknown as Result<MigrationReport>;
  const ledgerIdxRes = await store.query(
    'CREATE INDEX IF NOT EXISTS platform_migrations_phase_idx ON platform_migrations (phase)',
    [],
  );
  if (ledgerIdxRes.status === 'error') return ledgerIdxRes as unknown as Result<MigrationReport>;
  const qRes = await store.query<{ filename: string }>('SELECT filename FROM platform_migrations WHERE phase=$1', [phase]);
  if (qRes.status === 'error') return qRes as unknown as Result<MigrationReport>;
  // degraded also considered ok for migrations? treat as error passthrough
  if ((qRes as { status: string }).status === 'degraded') return qRes as unknown as Result<MigrationReport>;
  const rows = (qRes as { status: 'ok'; value: { filename: string }[] }).value;
  const appliedSet = new Set(rows.map((r) => r.filename));
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const entry of filtered) {
    const f = entry.key;
    if (appliedSet.has(f)) {
      skipped.push(f);
      continue;
    }
    if (entry.platform && !MIGRATION_NAME_RE.test(f)) {
      return err(
        makeError({
          class: 'validation',
          code: 'data.invalid_migration_name',
          userMessage: 'Invalid migration name.',
          operatorDetail: `migrate: invalid migration name ${f}`,
          retryable: false,
        }),
      );
    }
    let content: string;
    try {
      content = fs.readFileSync(entry.abs, 'utf8');
    } catch (e) {
      return err(
        makeError({
          class: 'internal',
          code: 'data.migration_failed',
          userMessage: 'Internal error.',
          operatorDetail: `migration ${f} read failed: ${String((e as { message?: string })?.message ?? e)}`,
          retryable: false,
          cause: e,
        }),
      );
    }
    const checksum = createHash('sha256').update(content).digest('hex');
    const appliedAt = clock.now().toISOString();
    const txRes = await store.tx(async (tx) => {
      const stmts = splitSqlStatements(content);
      for (const stmt of stmts) {
        const r = await tx.query(stmt, []);
        if (r.status === 'error') {
          const re = r as unknown as { error: { operatorDetail?: string; message?: string } };
          const detail = re.error.operatorDetail ?? re.error.message ?? String(r);
          return err(
            makeError({
              class: 'internal',
              code: 'data.migration_failed',
              userMessage: 'Internal error.',
              operatorDetail: `migration ${f} failed: ${String(detail)}`,
              retryable: false,
              cause: re.error,
            }),
          );
        }
      }
      const ins = await tx.query(
        "INSERT INTO platform_migrations(filename, phase, checksum_sha256, applied_at, applied_by) VALUES ($1,$2,$3,$4,'data:migrations')",
        [f, phase, checksum, appliedAt],
      );
      if (ins.status === 'error') {
        const ie = ins as unknown as { error: { operatorDetail?: string } };
        return err(
          makeError({
            class: 'internal',
            code: 'data.migration_failed',
            userMessage: 'Internal error.',
            operatorDetail: `migration ${f} ledger insert failed: ${String(ie.error.operatorDetail ?? String(ins))}`,
            retryable: false,
            cause: ie.error,
          }),
        );
      }
      return ok(undefined);
    });
    if (txRes.status === 'error') {
      if (txRes.error.code === 'data.migration_failed') {
        return txRes as unknown as Result<MigrationReport>;
      }
      return err(
        makeError({
          class: 'internal',
          code: 'data.migration_failed',
          userMessage: 'Internal error.',
          operatorDetail: `migration ${f} failed: ${txRes.error.operatorDetail}`,
          retryable: false,
          cause: txRes.error.cause ?? txRes.error,
        }),
      );
    }
    applied.push(f);
  }
  return ok({ applied, skipped, phase });
}
