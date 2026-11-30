import { z } from "zod";
import { ok, err, makeError } from "@fp/kernel";
import type { Result, Locale } from "@fp/kernel";
import type { ProductDefinition } from "./define.js";

export interface PublicPageType {
  slug: string;
  template: string;
  requiredConfigKeys: string[];
  readableEntities: string[];
  indexable: boolean;
}

export interface PublicSurfaceDeclaration {
  pageTypes: PublicPageType[];
  sitemapPolicy: 'all' | 'declared' | 'none';
  robotsPolicy: 'index' | 'noindex';
  structuredDataType: string;
  localeDefault: Locale;
}

export const PublicPageTypeSchema = z.object({
  slug: z.string().min(1),
  template: z.string().min(1),
  requiredConfigKeys: z.array(z.string()),
  readableEntities: z.array(z.string()),
  indexable: z.boolean(),
});

export const PublicSurfaceDeclarationSchema = z.object({
  pageTypes: z.array(PublicPageTypeSchema),
  sitemapPolicy: z.enum(['all', 'declared', 'none']),
  robotsPolicy: z.enum(['index', 'noindex']),
  structuredDataType: z.string().min(1).max(120),
  localeDefault: z.enum(['es-PE', 'en-US']),
});

const KEY_REGEX = /^[a-z][a-zA-Z0-9_.]{2,63}$/;

export function validatePublicSurface(def: ProductDefinition<unknown>): Result<void> {
  const surface = (def as { publicSurface?: PublicSurfaceDeclaration }).publicSurface;
  if (surface === undefined) return ok(undefined);
  const seen = new Set<string>();
  for (const page of surface.pageTypes) {
    if (!page.slug.startsWith('/')) {
      return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_slug', userMessage: 'Invalid public page slug.', operatorDetail: `validatePublicSurface: slug must start with / got ${page.slug}`, retryable: false }));
    }
    if (seen.has(page.slug)) {
      return err(makeError({ class: 'validation', code: 'contract.public_surface_duplicate_slug', userMessage: 'Duplicate public page slug.', operatorDetail: `validatePublicSurface: duplicate slug ${page.slug}`, retryable: false }));
    }
    seen.add(page.slug);
    for (const key of page.requiredConfigKeys) {
      if (!KEY_REGEX.test(key)) {
        return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_key', userMessage: 'Invalid config key.', operatorDetail: `validatePublicSurface: bad key ${key}`, retryable: false }));
      }
    }
    for (const entityName of page.readableEntities) {
      const decl = def.dataModel.find((d) => d.name === entityName);
      if (!decl || (decl as unknown as { publiclyReadable?: boolean }).publiclyReadable !== true) {
        return err(makeError({ class: 'validation', code: 'contract.public_surface_entity_not_public', userMessage: 'Entity is not public.', operatorDetail: `validatePublicSurface: entity not public ${entityName}`, retryable: false }));
      }
    }
  }
  if (!['all', 'declared', 'none'].includes(surface.sitemapPolicy)) {
    return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_policy', userMessage: 'Invalid sitemap policy.', operatorDetail: 'validatePublicSurface: bad sitemapPolicy', retryable: false }));
  }
  if (!['index', 'noindex'].includes(surface.robotsPolicy)) {
    return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_policy', userMessage: 'Invalid robots policy.', operatorDetail: 'validatePublicSurface: bad robotsPolicy', retryable: false }));
  }
  if (typeof surface.structuredDataType !== 'string' || surface.structuredDataType.length < 1 || surface.structuredDataType.length > 120) {
    return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_structured', userMessage: 'Invalid structured data type.', operatorDetail: 'validatePublicSurface: bad structuredDataType', retryable: false }));
  }
  if (surface.localeDefault !== 'es-PE' && surface.localeDefault !== 'en-US') {
    return err(makeError({ class: 'validation', code: 'contract.public_surface_bad_locale', userMessage: 'Invalid locale.', operatorDetail: 'validatePublicSurface: bad localeDefault', retryable: false }));
  }
  return ok(undefined);
}
