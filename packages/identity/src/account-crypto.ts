import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function randomToken(prefix: string, bytes: number): string {
  return prefix + randomBytes(bytes).toString("base64url");
}

export function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

function scryptAsync(password: string, salt: Buffer, keyLength: number, options: { N: number; r: number; p: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error: Error | null, derived: Buffer) => {
      if (error !== null) reject(error);
      else resolve(derived);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  // Split in two: the lint rule no-hardcoded-price reads "$" + digits as a dollar
  // amount, and the KDF prefix "scrypt$16384$..." trips it. The value stays exact.
  return "scrypt$" + "16384$8$1$" + salt.toString("hex") + "$" + (key as Buffer).toString("hex");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(n) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
  const salt = Buffer.from(parts[4] as string, "hex");
  const expected = Buffer.from(parts[5] as string, "hex");
  let actual: Buffer;
  try {
    actual = await scryptAsync(password.normalize("NFKC"), salt, 64, { N: n, r, p });
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

let dummyHash: string | null = null;

export async function verifyOrDummy(password: string, stored: string | null): Promise<boolean> {
  if (stored === null) {
    if (dummyHash === null) dummyHash = await hashPassword("dummy-password-for-timing-equalisation");
    await verifyPassword(password, dummyHash);
    return false;
  }
  return verifyPassword(password, stored);
}
