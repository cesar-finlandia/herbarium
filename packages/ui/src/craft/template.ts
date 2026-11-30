// The sentence template: every {name} replaced, a missing value throws.
// Binds product-ui.spec.md section 6 (messages).
const PLACEHOLDER = /\{([a-zA-Z0-9_]+)\}/g;

/** Replaces every {name} in the template. Throws when a value is absent. */
export function renderTemplate(template: string, values: Record<string, string | number>): string {
  return template.replace(PLACEHOLDER, (_match, name: string) => {
    const value = values[name];
    if (value === undefined) throw new Error(`missing value: ${name}`);
    return String(value);
  });
}
