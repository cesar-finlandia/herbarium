// @fp/data entities — entity declaration registry and type mapping
// DB row insert into data_entities is deferred to migrations sync (documented here)
// This module maintains in-memory allow-list; DB sync happens in migrations.ts syncEntityRegistry()
import type { EntityDeclaration, EntityColumn, RetentionClass } from '@fp/contract';
import type { Result } from '@fp/kernel';
import { ok, err, makeError } from '@fp/kernel';

const entityMap = new Map<string, EntityDeclaration>();

export function getEntityMap(): ReadonlyMap<string, EntityDeclaration> {
  return entityMap;
}

const PG_TYPE_MAP: Record<string, string> = { text: 'TEXT', integer: 'INTEGER', bigint: 'BIGINT', boolean: 'BOOLEAN', timestamptz: 'TIMESTAMPTZ', jsonb: 'JSONB', uuid: 'UUID', numeric: 'NUMERIC', date: 'DATE' };

export function mapColumnType(t: string): Result<string> {
  const mapped = PG_TYPE_MAP[t];
  if (mapped === undefined) {
    return err(makeError({ class: 'validation', code: 'data.invalid_column_type', userMessage: 'Invalid column type.', operatorDetail: `mapColumnType: unknown type ${t}`, retryable: false }));
  }
  return ok(mapped);
}

export function registerEntities(decls: EntityDeclaration[]): Result<void> {
  if (decls.length === 0) return ok(undefined);
  const nameRegex = /^[a-z][a-z0-9_]{2,63}$/;
  const migrationFileRegex = /^[a-z0-9_./-]+\.sql$/;
  const retentionClasses: RetentionClass[] = ['ephemeral_24h', 'short_30d', 'standard_1y', 'contractual_7y', 'clinical_20y', 'until_deletion'];
  const validTypes = new Set(['text', 'integer', 'bigint', 'boolean', 'timestamptz', 'jsonb', 'uuid', 'numeric', 'date']);
  for (const decl of decls) {
    if (!nameRegex.test(decl.name)) {
      return err(makeError({ class: 'validation', code: 'data.invalid_entity_name', userMessage: 'Invalid entity name.', operatorDetail: `registerEntities: invalid name ${decl.name}`, retryable: false }));
    }
    if (decl.tenantColumn !== 'tenant_id') {
      return err(makeError({ class: 'validation', code: 'data.tenant_column_must_be_tenant_id', userMessage: 'Tenant column must be tenant_id.', operatorDetail: `registerEntities: tenantColumn must be tenant_id got ${decl.tenantColumn}`, retryable: false }));
    }
    if (!decl.columns || decl.columns.length < 1 || !decl.columns.some((c) => c.name === 'id' && c.type === 'uuid')) {
      return err(makeError({ class: 'validation', code: 'data.missing_id_column', userMessage: 'Missing id column.', operatorDetail: `registerEntities: entity ${decl.name} missing id uuid column`, retryable: false }));
    }
    for (const col of decl.columns) {
      if (col.name !== 'id' && !nameRegex.test(col.name)) {
        return err(makeError({ class: 'validation', code: 'data.invalid_column_type', userMessage: 'Invalid column.', operatorDetail: `registerEntities: invalid column name ${col.name}`, retryable: false }));
      }
      if (!validTypes.has(col.type)) {
        return err(makeError({ class: 'validation', code: 'data.invalid_column_type', userMessage: 'Invalid column type.', operatorDetail: `registerEntities: invalid column type ${col.type}`, retryable: false }));
      }
    }
    if (!retentionClasses.includes(decl.retentionClass as RetentionClass)) {
      return err(makeError({ class: 'validation', code: 'data.invalid_retention_class', userMessage: 'Invalid retention class.', operatorDetail: `registerEntities: invalid retentionClass ${decl.retentionClass}`, retryable: false }));
    }
    if (!Array.isArray(decl.migrationFiles)) {
      return err(makeError({ class: 'validation', code: 'data.invalid_migration_file', userMessage: 'Invalid migration file.', operatorDetail: `registerEntities: migrationFiles must be array`, retryable: false }));
    }
    for (const f of decl.migrationFiles) {
      if (typeof f !== 'string' || f.length === 0 || !migrationFileRegex.test(f)) {
        return err(makeError({ class: 'validation', code: 'data.invalid_migration_file', userMessage: 'Invalid migration file.', operatorDetail: `registerEntities: invalid migration file ${f}`, retryable: false }));
      }
    }
    const existing = entityMap.get(decl.name);
    if (existing) {
      const sameColumns = JSON.stringify(existing.columns) === JSON.stringify(decl.columns);
      const sameRetention = existing.retentionClass === decl.retentionClass;
      if (!sameColumns || !sameRetention) {
        return err(makeError({ class: 'conflict', code: 'data.entity_conflict', userMessage: 'Entity already registered with different shape.', operatorDetail: `registerEntities: conflict for ${decl.name}`, retryable: false }));
      }
      continue;
    }
    entityMap.set(decl.name, decl);
  }
  return ok(undefined);
}
