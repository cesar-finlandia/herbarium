// @fp/data internals - package-private access to the pool, object store, clock and ids of a DataLayer (DP-EXT-DATA)
import type postgres from 'postgres';
import type { S3Client } from '@aws-sdk/client-s3';
import type { Clock, IdGenerator } from '@fp/kernel';
import type { DataLayer } from './index.js';

export interface DataInternals {
  pool: ReturnType<typeof postgres>;
  s3: S3Client;
  bucket: string;
  clock: Clock;
  ids: IdGenerator;
}

const REGISTRY = new WeakMap<object, DataInternals>();

export function registerInternals(layer: DataLayer, internals: DataInternals): void {
  REGISTRY.set(layer as unknown as object, internals);
}

export function getInternals(layer: DataLayer): DataInternals {
  const found = REGISTRY.get(layer as unknown as object);
  if (found === undefined) {
    throw new Error('data.internals_missing: the value is not a DataLayer created by createDataLayer');
  }
  return found;
}
