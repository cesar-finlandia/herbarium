export const ACCOUNT_LIMITS: {
  readonly codeDigits: 6;
  readonly codeTtlSeconds: 600;
  readonly codeMaxAttempts: 5;
  readonly sessionIdleSeconds: 2592000;
  readonly sessionAbsoluteSeconds: 7776000;
  readonly passwordMinLength: 10;
  readonly passwordMaxLength: 200;
  readonly stepUpSeconds: 600;
  readonly resetTtlSeconds: 3600;
  readonly activeWriteIntervalSeconds: 60;
  readonly maxDevices: 20;
  readonly deviceLabelMaxLength: 60;
  readonly emailMaxLength: 254;
  readonly maxPendingCount: 1000000;
} = {
  codeDigits: 6,
  codeTtlSeconds: 600,
  codeMaxAttempts: 5,
  sessionIdleSeconds: 2592000,
  sessionAbsoluteSeconds: 7776000,
  passwordMinLength: 10,
  passwordMaxLength: 200,
  stepUpSeconds: 600,
  resetTtlSeconds: 3600,
  activeWriteIntervalSeconds: 60,
  maxDevices: 20,
  deviceLabelMaxLength: 60,
  emailMaxLength: 254,
  maxPendingCount: 1000000,
};

export const DISPOSABLE_EMAIL_DOMAINS: readonly string[] = [
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "trashmail.com",
  "throwawaymail.com",
  "getnada.com",
  "sharklasers.com",
  "maildrop.cc",
  "dispostable.com",
  "fakeinbox.com",
  "mintemail.com",
  "mohmal.com",
  "emailondeck.com",
  "spamgourmet.com",
  "tempinbox.com",
  "mailnesia.com",
  "burnermail.io",
  "moakt.com",
  "tmpmail.org",
  "mytemp.email",
  "discard.email",
];

export function normalizeEmail(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toLowerCase();
  if (s.length < 3 || s.length > 254) return null;
  if (/\s/.test(s)) return null;
  if (s.split("@").length !== 2) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) return null;
  return s;
}

export function emailDomain(email: string): string {
  return email.slice(email.indexOf("@") + 1);
}

export function isDisposableDomain(domain: string): boolean {
  return DISPOSABLE_EMAIL_DOMAINS.includes(domain.trim().toLowerCase());
}

export function normalizeCode(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

export function validatePasswordLength(password: string): boolean {
  return typeof password === "string" && password.length >= 10 && password.length <= 200;
}

export function cleanDeviceLabel(raw: string): string {
  if (typeof raw !== "string") return "This browser";
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60).trim();
  return cleaned === "" ? "This browser" : cleaned;
}

export function addSeconds(date: Date, seconds: number): string {
  return new Date(date.getTime() + seconds * 1000).toISOString();
}
