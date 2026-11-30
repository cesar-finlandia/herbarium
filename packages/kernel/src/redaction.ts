import { makeError } from './errors.js';

export type SensitiveClass = 'pii_name' | 'pii_email' | 'pii_phone' | 'pii_address' | 'secret' | 'financial' | 'health' | 'customer_content';
export type DetectorId = 'email' | 'iban' | 'credit_card' | 'api_key' | 'jwt' | 'phone' | 'ipv4';
export interface RedactionPolicy {
  classes: SensitiveClass[];
  mode: 'remove' | 'tokenize';
  detectors: DetectorId[];
}
export interface RedactionFinding {
  path: string;
  class: SensitiveClass;
  detector?: DetectorId;
  action: 'removed' | 'tokenized';
}

const RE_EMAIL = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
const RE_IBAN = /\b[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}\b/g;
const RE_CC = /\b(?:\d[ -]*?){13,19}\b/g;
const RE_API = /\b(?:sk_|pk_)[a-zA-Z0-9]{16,}\b/g;
const RE_JWT = /\beyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\b/g;
const RE_PHONE = /\+?[0-9][0-9 \-\(\)]{7,}[0-9]/g;
const RE_IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

const DETECTOR_ORDER: DetectorId[] = ['email', 'iban', 'credit_card', 'api_key', 'jwt', 'phone', 'ipv4'];

const DETECTOR_TO_CLASS: Record<DetectorId, SensitiveClass> = {
  email: 'pii_email',
  iban: 'financial',
  credit_card: 'financial',
  api_key: 'secret',
  jwt: 'secret',
  phone: 'pii_phone',
  ipv4: 'pii_address',
};

const DETECTOR_REGEX: Record<DetectorId, RegExp> = {
  email: RE_EMAIL,
  iban: RE_IBAN,
  credit_card: RE_CC,
  api_key: RE_API,
  jwt: RE_JWT,
  phone: RE_PHONE,
  ipv4: RE_IPV4,
};

function luhnCheck(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function hasDetectorMatch(value: string, detector: DetectorId): boolean {
  const re = DETECTOR_REGEX[detector];
  // reset lastIndex for global regex
  re.lastIndex = 0;
  if (detector === 'credit_card') {
    let m: RegExpExecArray | null;
    // use exec loop to handle global
    re.lastIndex = 0;
    while ((m = re.exec(value)) !== null) {
      const raw = m[0] ?? '';
      const stripped = raw.replace(/[ \-]/g, '');
      if (stripped.length >= 13 && stripped.length <= 19 && /^\d+$/.test(stripped) && luhnCheck(stripped)) {
        return true;
      }
      // avoid infinite loop on zero-length match
      if (m[0].length === 0) re.lastIndex++;
    }
    return false;
  }
  // for other detectors, test via lastIndex reset
  re.lastIndex = 0;
  const result = re.test(value);
  re.lastIndex = 0;
  return result;
}

export function tagSensitive<T>(value: T, cls: SensitiveClass): T {
  if (value !== null && typeof value === 'object') {
    try {
      Object.defineProperty(value as object, '__sensitive_class', {
        value: cls,
        enumerable: false,
        writable: false,
        configurable: true,
      });
    } catch {
      // ignore if cannot define
    }
    return value;
  }
  if (typeof value === 'string') {
    const s = new String(value as unknown as string) as unknown as T;
    try {
      Object.defineProperty(s as object, '__sensitive_class', {
        value: cls,
        enumerable: false,
        writable: false,
        configurable: true,
      });
    } catch {
      // ignore
    }
    return s;
  }
  // for other primitives try to box if possible via Object wrapper
  try {
    const obj = Object(value as unknown as object);
    if (obj !== null && typeof obj === 'object' && obj !== (value as unknown)) {
      Object.defineProperty(obj, '__sensitive_class', {
        value: cls,
        enumerable: false,
        writable: false,
        configurable: true,
      });
      return obj as unknown as T;
    }
  } catch {
    // ignore
  }
  return value;
}

export function redact(
  input: unknown,
  policy: RedactionPolicy,
): { output: unknown; findings: RedactionFinding[]; tokens: Record<string, string> } {
  // Collect sensitive markers from original input before JSON clone (which loses non-enumerable props and String wrappers)
  const markerMap = new Map<string, SensitiveClass>();
  const originalStrings = new Map<string, string>();
  const visited = new WeakSet<object>();
  try {
    (function collect(node: unknown, path: string) {
      if (node !== null && typeof node === 'object') {
        if (visited.has(node as object)) return;
        visited.add(node as object);
      }
      if (node !== null && (typeof node === 'object' || typeof node === 'string')) {
        try {
          const desc = Object.getOwnPropertyDescriptor(node as object, '__sensitive_class');
          const anyVal = node as Record<string, unknown>;
          let cls: SensitiveClass | undefined;
          if (desc) cls = desc.value as SensitiveClass;
          else if (node !== null && typeof node === 'object' && '__sensitive_class' in (node as object)) {
            cls = (anyVal as { __sensitive_class?: SensitiveClass }).__sensitive_class;
          }
          if (cls !== undefined) {
            markerMap.set(path, cls);
            const sv = typeof node === 'string' ? node : node instanceof String ? (node as String).valueOf() as string : null;
            if (sv !== null) originalStrings.set(path, sv);
            else if (typeof node === 'object') {
              try { originalStrings.set(path, String(node)); } catch {}
            }
          }
        } catch {}
      }
      if (Array.isArray(node)) {
        for (let i = 0; i < (node as unknown[]).length; i++) {
          const child = (node as unknown[])[i];
          const childPath = path ? path + '[*]' : '[*]';
          collect(child, childPath);
        }
      } else if (node !== null && typeof node === 'object' && !(node instanceof String)) {
        for (const k of Object.keys(node as Record<string, unknown>)) {
          const child = (node as Record<string, unknown>)[k];
          const childPath = path ? path + '.' + k : k;
          collect(child, childPath);
        }
      }
    })(input, '');
  } catch {
    // ignore collect errors; JSON stringify will handle validation
  }

  let output: unknown;
  try {
    const json = JSON.stringify(input);
    if (json === undefined) {
      throw new Error('JSON.stringify returned undefined');
    }
    output = JSON.parse(json);
  } catch (e) {
    throw makeError({
      class: 'validation',
      code: 'kernel.invalid_input',
      userMessage: 'Input must be JSON serializable.',
      operatorDetail: 'redact: input not clonable: ' + String((e as Error)?.message ?? String(e)),
      retryable: false,
    });
  }

  const findings: RedactionFinding[] = [];
  const tokens: Record<string, string> = {};
  let counter = 1;

  function getSensitiveClass(val: unknown): SensitiveClass | undefined {
    if (val !== null && (typeof val === 'object' || typeof val === 'string')) {
      try {
        const desc = Object.getOwnPropertyDescriptor(val as object, '__sensitive_class');
        if (desc) return desc.value as SensitiveClass;
        // also check direct property access for String objects
        const anyVal = val as Record<string, unknown>;
        if ('__sensitive_class' in (val as object)) {
          return (anyVal as { __sensitive_class?: SensitiveClass }).__sensitive_class;
        }
      } catch {
        // ignore
      }
    }
    return undefined;
  }

  function stringValue(val: unknown): string | null {
    if (typeof val === 'string') return val;
    if (val instanceof String) return val.valueOf() as string;
    return null;
  }

  function replaceValue(parent: unknown, key: string | number | null, newVal: unknown): void {
    if (key === null) {
      // root replacement: mutate output reference via wrapper object
      // handled by caller
      return;
    }
    if (Array.isArray(parent)) {
      (parent as unknown[])[key as number] = newVal;
    } else if (parent !== null && typeof parent === 'object') {
      (parent as Record<string, unknown>)[key as string] = newVal;
    }
  }

  // handle root primitive string case directly
  const rootStr = stringValue(output);
  const rootCls = getSensitiveClass(output);
  // We will do recursive walk; root case will be handled similarly via walk function with parent null

  function walk(node: unknown, path: string, parent: unknown, key: string | number | null): void {
    // Check sensitive marker first (direct or via pre-collected map to survive JSON clone)
    let cls = getSensitiveClass(node);
    if (cls === undefined) cls = markerMap.get(path);
    if (cls !== undefined && policy.classes.includes(cls)) {
      const action = policy.mode === 'remove' ? 'removed' : 'tokenized';
      let replacement: unknown;
      if (policy.mode === 'remove') {
        replacement = '[REDACTED:' + cls + ']';
      } else {
        const token = '__RDX_' + cls.toUpperCase() + '_' + counter + '__';
        counter++;
        const originalStr = originalStrings.get(path) ?? stringValue(node) ?? String(node);
        tokens[token] = originalStr;
        replacement = token;
      }
      findings.push({
        path,
        class: cls,
        action: action as 'removed' | 'tokenized',
      });
      if (key === null) {
        // root node is tagged value; we need to allow caller to capture replacement
        // For root, we mutate output variable via closure - use a wrapper
        // Since walk is called with parent null, we set output directly
        output = replacement;
      } else {
        replaceValue(parent, key, replacement);
      }
      return;
    }

    const sVal = stringValue(node);
    if (sVal !== null) {
      // check detectors in order, first enabled wins
      for (const det of DETECTOR_ORDER) {
        if (!policy.detectors.includes(det)) continue;
        if (hasDetectorMatch(sVal, det)) {
          const mappedClass = DETECTOR_TO_CLASS[det];
          // Note: findings class is mapped class, not checking policy.classes? Spec says detector mapping regardless. Policy classes filter only for tagSensitive? Handout says tagSensitive marker check first (policy.classes includes marker), else string detector regexes. So detector path does not filter by classes? But detector-to-class mapping is used.
          const action = policy.mode === 'remove' ? 'removed' : 'tokenized';
          let replacement: unknown;
          if (policy.mode === 'remove') {
            replacement = '[REDACTED:' + mappedClass + ']';
          } else {
            const token = '__RDX_' + mappedClass.toUpperCase() + '_' + counter + '__';
            counter++;
            tokens[token] = sVal;
            replacement = token;
          }
          findings.push({
            path,
            class: mappedClass,
            detector: det,
            action: action as 'removed' | 'tokenized',
          });
          if (key === null) {
            output = replacement;
          } else {
            replaceValue(parent, key, replacement);
          }
          return;
        }
      }
      return;
    }

    if (Array.isArray(node)) {
      for (let i = 0; i < (node as unknown[]).length; i++) {
        const child = (node as unknown[])[i];
        const childPath = path ? path + '[*]' : '[*]';
        walk(child, childPath, node, i);
      }
      return;
    }

    if (node !== null && typeof node === 'object') {
      // plain object
      for (const k of Object.keys(node as Record<string, unknown>)) {
        const child = (node as Record<string, unknown>)[k];
        const childPath = path ? path + '.' + k : k;
        walk(child, childPath, node, k);
      }
    }
  }

  // start walk
  // If output is null/primitive not handled above, nothing to do
  // For object/array root, we already handled root string case via walk, but we need to ensure root marker handled
  // Re-evaluate root as string or tagged before recursing
  // Use temporary wrapper to allow root replacement tracking
  const initialRootCls = getSensitiveClass(output) ?? markerMap.get('');
  const initialRootStr = stringValue(output);
  let rootHandled = false;
  if (initialRootCls !== undefined && policy.classes.includes(initialRootCls)) {
    // will be handled inside walk with key null
    walk(output, '', null, null);
    rootHandled = true;
  } else if (initialRootStr !== null) {
    for (const det of DETECTOR_ORDER) {
      if (!policy.detectors.includes(det)) continue;
      if (hasDetectorMatch(initialRootStr, det)) {
        // handled via walk as well
        walk(output, '', null, null);
        rootHandled = true;
        break;
      }
    }
  }
  if (!rootHandled) {
    if (Array.isArray(output)) {
      for (let i = 0; i < (output as unknown[]).length; i++) {
        const child = (output as unknown[])[i];
        const childPath = '[*]';
        walk(child, childPath, output, i);
      }
    } else if (output !== null && typeof output === 'object') {
      for (const k of Object.keys(output as Record<string, unknown>)) {
        const child = (output as Record<string, unknown>)[k];
        const childPath = k;
        walk(child, childPath, output, k);
      }
    }
  }

  return { output, findings, tokens };
}

export function detokenize(text: string, tokens: Record<string, string>): string {
  let result = text;
  for (const [token, original] of Object.entries(tokens)) {
    result = result.split(token).join(original);
  }
  return result;
}
