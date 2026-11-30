// The theme helpers: the before-paint init script, storage read, and apply.
// Binds product-ui.spec.md section 4 (theme switch).
export type Theme = "light" | "dark";

/** Returns the inline script that sets <html data-theme> before first paint. */
export function themeInitScript(storageKey: string): string {
  const key = JSON.stringify(storageKey);
  return (
    `try{var t=localStorage.getItem(${key});` +
    `if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}` +
    `document.documentElement.setAttribute("data-theme",t);` +
    `}catch(e){document.documentElement.setAttribute("data-theme","light");}`
  );
}

/** Reads the stored theme. Null when storage is blocked or empty. */
export function readStoredTheme(storageKey: string): Theme | null {
  try {
    const raw = localStorage.getItem(storageKey);
    return raw === "light" || raw === "dark" ? raw : null;
  } catch {
    return null;
  }
}

/** Sets the attribute and stores it. Never throws, even when storage is blocked. */
export function applyTheme(theme: Theme, storageKey: string): void {
  try {
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
    }
  } catch {
    /* the attribute is best-effort outside a browser */
  }
  try {
    localStorage.setItem(storageKey, theme);
  } catch {
    /* blocked storage: the attribute above still applies for this visit */
  }
}
