import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import { isErr, ok } from "@fp/kernel";
import { contract as placesContract } from "../../places/contract/index.js";
import { contract as recordsContract } from "../../records/contract/index.js";
import { mapDownstream } from "./common.js";
import type { In, Out } from "./types.js";

export async function mapRecords(
  ctx: ModuleContext,
  input: In<"map_records">,
): Promise<Result<Out<"map_records">>> {
  const records = ctx.client(recordsContract);
  const places = ctx.client(placesContract);
  const listInput: { dayLogId?: string; limit: number } = { limit: 50 };
  if (input.dayLogId !== undefined) listInput.dayLogId = input.dayLogId;
  const list = await records.list_records(listInput);
  if (isErr(list)) return mapDownstream(list);
  const states = new Map(
    list.value.items.map((item) => [item.id, item.status.flags.state]),
  );
  const viewInput: { dayLogId?: string } = {};
  if (input.dayLogId !== undefined) viewInput.dayLogId = input.dayLogId;
  const view = await places.pins_for_view(viewInput);
  if (isErr(view)) return mapDownstream(view);
  const pins = view.value.pins
    .filter((pin) => states.has(pin.specimenId))
    .map((pin) => ({
      ...pin,
      state: states.get(pin.specimenId) ?? pin.state,
    }));
  const clustered = await places.cluster_pins({ pins, zoom: input.zoom });
  if (isErr(clustered)) return mapDownstream(clustered);
  return ok({
    pins,
    clusters: clustered.value.clusters,
    withheld: view.value.withheld,
  });
}
