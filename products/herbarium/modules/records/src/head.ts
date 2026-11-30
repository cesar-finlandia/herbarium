import { Rank, SpecimenState } from "../../vocab/contract/index.js";

export function specimenHead(row: Record<string, unknown>): {
  id: string;
  ref: { dayLogId: string; createdAt: string; photoCount: number };
  status: {
    identity: { name?: string; rank?: "species" | "genus" | "family" };
    flags: {
      state: "draft" | "tied" | "awaiting" | "confirmed" | "rejected";
      lane?: "on_device" | "in_cloud";
      sensitive: boolean;
    };
  };
} {
  const name = String(row["name"] ?? "");
  const rank = String(row["rank"] ?? "");
  const lane = String(row["lane"] ?? "");
  return {
    id: String(row["id"]),
    ref: {
      dayLogId: String(row["day_log_id"]),
      createdAt: String(row["created_at"]),
      photoCount: Number(row["photo_count"]),
    },
    status: {
      identity: {
        ...(name === "" ? {} : { name }),
        ...(rank === "" ? {} : { rank: Rank.parse(rank) }),
      },
      flags: {
        state: SpecimenState.parse(row["state"]),
        ...(lane === "" ? {} : { lane: lane as "on_device" | "in_cloud" }),
        sensitive: row["sensitive"] === true,
      },
    },
  };
}

export function dayLogHead(row: Record<string, unknown>): {
  id: string;
  label: { name: string; placeName?: string };
  when: { day: string; specimenCount: number };
} {
  const placeName = String(row["place_name"] ?? "");
  return {
    id: String(row["id"]),
    label: {
      name: String(row["name"]),
      ...(placeName === "" ? {} : { placeName }),
    },
    when: {
      day: String(row["day"]),
      specimenCount: Number(row["specimen_count"]),
    },
  };
}
