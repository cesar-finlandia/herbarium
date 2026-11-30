// @fp/contract jsonschema — the single Zod → JSON Schema projection.
//
// Two consumers depend on this being one function, not two: `apigen.ts` (the public API
// description, `CON-12`) and `webmcp.ts` (the agent tool descriptor, `CON-16`). A product
// declares its input shape exactly once, in Zod; every machine-readable description of that
// shape is derived from it. A second hand-written projection is the thing `PGOV-ONE-01`
// forbids — and for an agent it is worse than duplication, because a tool schema that has
// drifted from the validator produces confident, well-formed, rejected calls.
//
// `.describe()` text is carried through deliberately. For OpenAPI it is documentation; for an
// agent tool it is the only thing standing between a parameter and a guess.

/** A JSON Schema (draft 2020-12 subset) as emitted by {@link zodToJsonSchema}. */
export type JsonSchema = Record<string, unknown>;

interface ZodDefLike {
  typeName?: string;
  description?: string;
  [k: string]: unknown;
}

function defOf(schema: unknown): ZodDefLike | null {
  if (!schema || typeof schema !== "object") return null;
  const def = (schema as { _def?: ZodDefLike })._def;
  if (!def || typeof def.typeName !== "string") return null;
  return def;
}

function describedBy(schema: unknown): string | undefined {
  const def = defOf(schema);
  const d = def?.description;
  return typeof d === "string" && d.length > 0 ? d : undefined;
}

/** String/number refinements Zod keeps in `checks`, mapped to their JSON Schema keywords. */
function applyChecks(def: ZodDefLike, out: JsonSchema): void {
  const checks = def["checks"];
  if (!Array.isArray(checks)) return;
  for (const raw of checks) {
    if (!raw || typeof raw !== "object") continue;
    const check = raw as { kind?: string; value?: unknown; regex?: { source?: string } };
    switch (check.kind) {
      case "min":
        if (out["type"] === "string") out["minLength"] = check.value;
        else if (out["type"] === "array") out["minItems"] = check.value;
        else out["minimum"] = check.value;
        break;
      case "max":
        if (out["type"] === "string") out["maxLength"] = check.value;
        else if (out["type"] === "array") out["maxItems"] = check.value;
        else out["maximum"] = check.value;
        break;
      case "int":
        out["type"] = "integer";
        break;
      case "regex":
        if (check.regex?.source) out["pattern"] = check.regex.source;
        break;
      case "email":
        out["format"] = "email";
        break;
      case "url":
        out["format"] = "uri";
        break;
      case "uuid":
        out["format"] = "uuid";
        break;
      case "datetime":
        out["format"] = "date-time";
        break;
      default:
        break;
    }
  }
}

/**
 * Project a Zod schema to JSON Schema.
 *
 * Unknown node kinds degrade to `{}` (accept anything) rather than throwing: a product that
 * declares an exotic input still gets a loadable manifest and a usable API description, and
 * the validator remains the authority on what is actually accepted.
 */
export function zodToJsonSchema(schema: unknown): JsonSchema {
  try {
    const def = defOf(schema);
    if (!def) return {};
    const typeName = def.typeName as string;
    const description = describedBy(schema);
    const withDescription = (out: JsonSchema): JsonSchema => {
      if (description !== undefined && out["description"] === undefined) out["description"] = description;
      return out;
    };

    switch (typeName) {
      case "ZodString": {
        const out: JsonSchema = { type: "string" };
        applyChecks(def, out);
        return withDescription(out);
      }
      case "ZodNumber": {
        const out: JsonSchema = { type: "number" };
        applyChecks(def, out);
        return withDescription(out);
      }
      case "ZodBigInt":
        return withDescription({ type: "integer" });
      case "ZodBoolean":
        return withDescription({ type: "boolean" });
      case "ZodDate":
        return withDescription({ type: "string", format: "date-time" });
      case "ZodEnum":
        return withDescription({ type: "string", enum: def["values"] as unknown[] });
      case "ZodNativeEnum":
        return withDescription({ type: "string", enum: Object.values(def["values"] as Record<string, unknown>) });
      case "ZodLiteral":
        return withDescription({ enum: [def["value"]] });
      case "ZodObject": {
        const shapeFn = def["shape"] as (() => Record<string, unknown>) | undefined;
        const shape = typeof shapeFn === "function" ? shapeFn() : ((def["shape"] as Record<string, unknown>) ?? {});
        const properties: JsonSchema = {};
        const required: string[] = [];
        for (const [key, value] of Object.entries(shape)) {
          properties[key] = zodToJsonSchema(value);
          const innerType = defOf(value)?.typeName;
          if (innerType !== "ZodOptional" && innerType !== "ZodDefault") required.push(key);
        }
        const out: JsonSchema = { type: "object", properties };
        if (required.length > 0) out["required"] = required;
        // An agent that may not invent parameters is an agent whose mistakes surface as a
        // schema error in its own loop rather than as a rejected call it cannot explain.
        const unknownKeys = def["unknownKeys"];
        if (unknownKeys !== "passthrough") out["additionalProperties"] = false;
        return withDescription(out);
      }
      case "ZodArray": {
        // Arrays do not use `checks`: Zod keeps their bounds as `_def.minLength` /
        // `_def.maxLength` / `_def.exactLength`, each either null or `{ value, message }`.
        const out: JsonSchema = { type: "array", items: zodToJsonSchema(def["type"]) };
        const bound = (key: string): number | undefined => {
          const raw = def[key] as { value?: unknown } | null | undefined;
          return raw != null && typeof raw.value === "number" ? raw.value : undefined;
        };
        const exact = bound("exactLength");
        if (exact !== undefined) {
          out["minItems"] = exact;
          out["maxItems"] = exact;
        } else {
          const min = bound("minLength");
          const max = bound("maxLength");
          if (min !== undefined) out["minItems"] = min;
          if (max !== undefined) out["maxItems"] = max;
        }
        return withDescription(out);
      }
      case "ZodRecord":
        return withDescription({
          type: "object",
          additionalProperties: zodToJsonSchema((def["valueType"] as unknown) ?? (def["value"] as unknown)),
        });
      case "ZodTuple": {
        const items = def["items"];
        return withDescription({
          type: "array",
          prefixItems: Array.isArray(items) ? items.map((i) => zodToJsonSchema(i)) : [],
        });
      }
      case "ZodOptional":
      case "ZodNullable": {
        const inner = zodToJsonSchema(def["innerType"]);
        return description === undefined ? inner : { ...inner, description };
      }
      case "ZodDefault": {
        const inner = zodToJsonSchema(def["innerType"]);
        const defaultFn = def["defaultValue"];
        if (typeof defaultFn === "function") {
          try {
            inner["default"] = (defaultFn as () => unknown)();
          } catch {
            /* a default that cannot be produced is simply not advertised */
          }
        }
        return description === undefined ? inner : { ...inner, description };
      }
      case "ZodEffects":
      case "ZodBranded":
      case "ZodReadonly": {
        const inner = zodToJsonSchema((def["schema"] as unknown) ?? (def["type"] as unknown) ?? (def["innerType"] as unknown));
        return description === undefined ? inner : { ...inner, description };
      }
      case "ZodUnion":
      case "ZodDiscriminatedUnion": {
        const options = def["options"];
        const list = Array.isArray(options) ? options : options instanceof Map ? [...options.values()] : [];
        if (list.length === 0) return withDescription({});
        return withDescription({ anyOf: list.map((o) => zodToJsonSchema(o)) });
      }
      case "ZodIntersection":
        return withDescription({ allOf: [zodToJsonSchema(def["left"]), zodToJsonSchema(def["right"])] });
      default:
        return withDescription({});
    }
  } catch {
    return {};
  }
}
