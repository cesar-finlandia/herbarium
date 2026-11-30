// Every result region of every screen, wired to its source (feeds the tests, the help buttons and the dashboards).
// Binds DP-UI §5.2: each region maps to the operation that feeds it; a region id of the help
// content with no entry here fails the data tests.
export interface RegionSource {
  engine: string;
  operation: string;
  field: string;
  in: Record<string, string>;
}

export const REGION_SOURCES: Record<string, RegionSource> = {
  "home-hero": { engine: "workspace", operation: "read_outing_sheet", field: "confirmed/total", in: { sheet: "sheetId" } },
  "ready-for-field": { engine: "assets", operation: "readiness", field: "model/packs/appCached/pending", in: { device: "deviceId" } },
  "records-table": { engine: "workspace", operation: "manage_outing", field: "records[]", in: { sheet: "sheetId" } },
  "lane-chip": { engine: "workspace", operation: "confirm_record", field: "lane", in: { record: "recordId" } },
  "trait-fit": { engine: "workspace", operation: "confirm_record", field: "fit.agreed/fit.total", in: { record: "recordId" } },
  "plate": { engine: "model", operation: "compare_pair", field: "comparison", in: { pair: "pairId" } },
  "capture-frame-check": { engine: "capture", operation: "frame_probe", field: "frames", in: { frame: "frameId" } },
  "sensitive-lane": { engine: "workspace", operation: "confirm_record", field: "detail.sensitive?", in: { record: "recordId" } },
  "circle-validations": { engine: "circle", operation: "circle_home", field: "invites/validations[]", in: { circle: "circleId" } },
  "circle-sharing": { engine: "circle", operation: "publish_record", field: "photos[]/licence", in: { dayLog: "dayLogId" } },
  "lanes-hero": { engine: "operator", operation: "lanes_home", field: "lanes.deviceShare/cloudCalls", in: { range: "today" } },
  "operator-spend": { engine: "operator", operation: "spend_today", field: "cap.paused/cap.spentToday", in: { range: "today" } },
  "flora-browser": { engine: "flora", operation: "list_taxa", field: "taxa[]", in: { key: "keyId", rank: "rank" } },
  "map-pins": { engine: "workspace", operation: "map_pins", field: "records[]/offline?", in: { bounds: "viewport" } },
};

// Reads one dotted path: `key[]` is the whole array, `key[].rest` maps `rest` over the
// array, a trailing `?` is answered as a boolean (present and not false).
function readPath(payload: unknown, path: string): unknown {
  let current = payload;
  for (const part of path.split(".")) {
    if (current === null || current === undefined) return undefined;
    const bracket = part.indexOf("[]");
    if (bracket === -1) {
      current = (current as Record<string, unknown>)[part];
      continue;
    }
    const value = (current as Record<string, unknown>)[part.slice(0, bracket)];
    if (!Array.isArray(value)) return undefined;
    const after = part.slice(bracket + 2);
    if (after === "") return value;
    return value.map((element) => readPath(element, after.replace(/^\./, "")));
  }
  return current;
}

function readPart(payload: unknown, part: string): unknown {
  const question = part.endsWith("?");
  const value = readPath(payload, question ? part.slice(0, -1) : part);
  return question ? value !== undefined && value !== null && value !== false : value;
}

/** The value a region shows for one operation result: each slash-separated field is resolved in turn. */
export function valueOf(regionId: string, payload: unknown): unknown {
  const source = REGION_SOURCES[regionId];
  if (source === undefined) throw new Error(`Herbarium region "${regionId}" has no source.`);
  const values = source.field.split("/").map((part) => readPart(payload, part));
  return values.length === 1 ? values[0] : values;
}
