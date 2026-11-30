// @fp/chassis synthetic — deterministic record generation

export interface SyntheticSpec { entity: string; count: number; seed: number; fields: Record<string,'name'|'email'|'company'|'date'|'amount'|'text'|'id'>; }

const FIRST_NAMES = ["Alice","Bob","Carol","David","Eve","Frank","Grace","Heidi","Ivan","Judy","Karl","Liam","Mona","Nina","Oscar","Peggy","Quinn","Rupert","Sybil","Trudy"];
const LAST_NAMES = ["Smith","Johnson","Williams","Brown","Jones","Garcia","Miller","Davis","Rodriguez","Martinez","Hernandez","Lopez","Gonzalez","Wilson","Anderson","Thomas","Taylor","Moore","Jackson","Martin"];
const COMPANIES = ["Acme Corp","Globex","Initech","Umbrella","Soylent","Wonka","Stark Industries","Wayne Enterprises","Cyberdyne","Oscorp","Massive Dynamic","Gekko & Co","MomCorp","Gringotts","Weyland-Yutani"];
const TEXT_WORDS = ["lorem","ipsum","dolor","sit","amet","consectetur","adipiscing","elit","sed","do","eiusmod","tempor","incididunt","ut","labore","et","dolore","magna","aliqua","enim"];

const ULID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function () {
    state += 0x6D2B79F5;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pseudoBytes(prng: () => number): Uint8Array {
  const bytes = new Uint8Array(10);
  for (let i = 0; i < 10; i++) {
    bytes[i] = Math.floor(prng() * 256);
  }
  return bytes;
}

function encodeTime(timeMs: number): string {
  let mod = timeMs;
  let out = "";
  for (let i = 9; i >= 0; i--) {
    const charIndex = mod % 32;
    out = ULID_ALPHABET[charIndex] + out;
    mod = Math.floor(mod / 32);
  }
  return out;
}

function encodeRandomFromBytes(bytes: Uint8Array): string {
  let out = "";
  let buffer = 0;
  let bits = 0;
  let idx = 0;
  for (let i = 0; i < 16; i++) {
    while (bits < 5) {
      const b = bytes[idx++] ?? 0;
      buffer = (buffer << 8) | b;
      bits += 8;
    }
    bits -= 5;
    const index = (buffer >> bits) & 31;
    out += ULID_ALPHABET[index] ?? "";
    buffer &= bits > 0 ? (1 << bits) - 1 : 0;
  }
  return out;
}

function encodeUlid(timeMs: number, randBytes: Uint8Array): string {
  return encodeTime(timeMs) + encodeRandomFromBytes(randBytes);
}

export function generateRecords(spec: SyntheticSpec): Record<string,unknown>[] {
  if (spec.count < 0 || spec.count > 10000) return [];
  const prng = mulberry32(spec.seed);
  function prngInt(min: number, max: number): number {
    return Math.floor(prng() * (max - min)) + min;
  }
  const fields = spec.fields ?? {};
  const entries = Object.entries(fields) as [string, 'name'|'email'|'company'|'date'|'amount'|'text'|'id'][];
  const isEmptyFields = entries.length === 0;
  const out: Record<string, unknown>[] = [];
  const baseMs = 1577836800000;
  for (let i = 0; i < spec.count; i++) {
    const record: Record<string, unknown> = {};
    if (!isEmptyFields) {
      for (const [fieldName, kind] of entries) {
        let value: unknown;
        switch (kind) {
          case 'name': {
            const first = FIRST_NAMES[prngInt(0, FIRST_NAMES.length)]!;
            const last = LAST_NAMES[prngInt(0, LAST_NAMES.length)]!;
            value = `${first} ${last}`;
            break;
          }
          case 'email': {
            const first = FIRST_NAMES[prngInt(0, FIRST_NAMES.length)]!;
            const last = LAST_NAMES[prngInt(0, LAST_NAMES.length)]!;
            value = `${first.toLowerCase()}.${last.toLowerCase()}@example.com`;
            break;
          }
          case 'company': {
            value = COMPANIES[prngInt(0, COMPANIES.length)]!;
            break;
          }
          case 'date': {
            const daysOffset = prngInt(0, 3650);
            const ms = baseMs + daysOffset * 86400000;
            value = new Date(ms).toISOString().slice(0, 10);
            break;
          }
          case 'amount': {
            value = prngInt(1000, 100000);
            break;
          }
          case 'text': {
            const wordCount = prngInt(5, 15);
            const words = Array(wordCount).fill(0).map(() => TEXT_WORDS[prngInt(0, TEXT_WORDS.length)]!).join(' ');
            value = words.charAt(0).toUpperCase() + words.slice(1);
            break;
          }
          case 'id': {
            const t = 1700000000000 + i;
            const rb = pseudoBytes(prng);
            const ulid = encodeUlid(t, rb);
            value = "id_" + ulid;
            break;
          }
          default:
            value = null;
        }
        record[fieldName] = value;
      }
    }
    out.push(record);
  }
  return out;
}
