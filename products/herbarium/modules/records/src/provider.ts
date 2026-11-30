import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { addSpecimen } from "./op-add-specimen.js";
import { attachPhoto } from "./op-attach-photo.js";
import { confirmSpecies } from "./op-confirm-species.js";
import { createDayLog } from "./op-create-day-log.js";
import { deleteRecords } from "./op-delete-records.js";
import { deriveMilestones } from "./op-derive-milestones.js";
import { exportDarwinCore } from "./op-export-darwin-core.js";
import { exportRecordPack } from "./op-export-record-pack.js";
import { getRecord } from "./op-get-record.js";
import { listDayLogs } from "./op-list-day-logs.js";
import { listRecords } from "./op-list-records.js";
import { outingProgress } from "./op-outing-progress.js";
import { queuePendingSync } from "./op-queue-pending-sync.js";
import { recordCounts } from "./op-record-counts.js";
import { rejectWithNote } from "./op-reject-with-note.js";
import { saveTraits } from "./op-save-traits.js";
import { setOrganTag } from "./op-set-organ-tag.js";
import { setOutingSheet } from "./op-set-outing-sheet.js";
import { syncWithStore } from "./op-sync-with-store.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    create_day_log: (input, invocation) => createDayLog(invocation ?? ctx, input as never),
    list_day_logs: (input, invocation) => listDayLogs(invocation ?? ctx, input as never),
    add_specimen: (input, invocation) => addSpecimen(invocation ?? ctx, input as never),
    attach_photo: (input, invocation) => attachPhoto(invocation ?? ctx, input as never),
    set_organ_tag: (input, invocation) => setOrganTag(invocation ?? ctx, input as never),
    save_traits: (input, invocation) => saveTraits(invocation ?? ctx, input as never),
    confirm_species: (input, invocation) => confirmSpecies(invocation ?? ctx, input as never),
    reject_with_note: (input, invocation) => rejectWithNote(invocation ?? ctx, input as never),
    set_outing_sheet: (input, invocation) => setOutingSheet(invocation ?? ctx, input as never),
    outing_progress: (input, invocation) => outingProgress(invocation ?? ctx, input as never),
    derive_milestones: (input, invocation) => deriveMilestones(invocation ?? ctx, input as never),
    list_records: (input, invocation) => listRecords(invocation ?? ctx, input as never),
    record_counts: (input, invocation) => recordCounts(invocation ?? ctx, input as never),
    export_record_pack: (input, invocation) => exportRecordPack(invocation ?? ctx, input as never),
    export_darwin_core: (input, invocation) => exportDarwinCore(invocation ?? ctx, input as never),
    delete_records: (input, invocation) => deleteRecords(invocation ?? ctx, input as never),
    queue_pending_sync: (input, invocation) => queuePendingSync(invocation ?? ctx, input as never),
    sync_with_store: (input, invocation) => syncWithStore(invocation ?? ctx, input as never),
    get_record: (input, invocation) => getRecord(invocation ?? ctx, input as never),
  },
});
