// @fp/ui login passkey - the only file in the repository that imports the browser WebAuthn library
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import type { PasskeyCeremony } from "./types.js";
import { LOGIN_STRINGS_EN } from "./strings.js";

export interface BrowserWebAuthn {
  startAuthentication: (args: { optionsJSON: never; useBrowserAutofill?: boolean }) => Promise<unknown>;
  startRegistration: (args: { optionsJSON: never }) => Promise<unknown>;
  supported: () => boolean;
}

export const realBrowserWebAuthn: BrowserWebAuthn = {
  startAuthentication: (a) => startAuthentication(a as never),
  startRegistration: (a) => startRegistration(a as never),
  supported: () => browserSupportsWebAuthn(),
};

export function passkeysSupported(w: BrowserWebAuthn = realBrowserWebAuthn): boolean {
  return w.supported();
}

export async function runAuthentication(
  c: PasskeyCeremony,
  opts: { conditional: boolean },
  w: BrowserWebAuthn = realBrowserWebAuthn,
): Promise<void> {
  const options = await c.getOptions();
  const response = await w.startAuthentication({ optionsJSON: options as never, useBrowserAutofill: opts.conditional });
  await c.submit(response);
}

export async function runRegistration(
  c: PasskeyCeremony,
  w: BrowserWebAuthn = realBrowserWebAuthn,
): Promise<void> {
  const options = await c.getOptions();
  const response = await w.startRegistration({ optionsJSON: options as never });
  await c.submit(response);
}

export function ceremonyMessage(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "NotAllowedError" || e.name === "AbortError") return LOGIN_STRINGS_EN.cancelled;
    if (e.message !== "") return e.message;
  }
  return LOGIN_STRINGS_EN.passkeyFailed;
}
