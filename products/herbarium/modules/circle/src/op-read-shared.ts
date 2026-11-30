import { isErr, ok } from "@fp/kernel";
import type { ModuleContext } from "@fp/contract";
import type { Result } from "@fp/kernel";
import type { In, Out } from "./types.js";
import { missing, selected } from "./common.js";
import { accountOwner, mayAct } from "./access.js";
import { loadPhotos } from "./shared-photos.js";
import { sharedHead } from "./shared-head.js";

export async function readShared(
  ctx: ModuleContext,
  input: In<"read_shared">,
): Promise<Result<Out<"read_shared">>> {
  const row = (await selected(ctx, "shared_record", { record_key: input.recordKey }))[0];
  if (row === undefined || !(await mayAct(ctx, input.recordKey))) {
    return missing("shared_record");
  }
  const photos = await loadPhotos(ctx, String(row["photos_json"] ?? "[]"));
  if (isErr(photos)) return photos;
  const head = await sharedHead(ctx, row);
  const traits = JSON.parse(String(row["traits_json"]));
  const content = { traits, photos: photos.value };
  const viewer = accountOwner(ctx) ? "owner" : "member";
  return ok({ head, content, viewer });
}
