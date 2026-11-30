// Relocation reason D-BND-09 — `NTF` and `UIK` are not universal dependencies
// and either would create a cycle, so the closed union lives in `KER`.
export type Locale = 'es-PE' | 'en-US';
export const DEFAULT_LOCALE: Locale = 'en-US';
export const LOCALES: readonly Locale[] = ['es-PE', 'en-US'] as const;
export function isLocale(value: unknown): value is Locale {
  return value === 'es-PE' || value === 'en-US';
}
