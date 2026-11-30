import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { browseFlora } from "./op-browse-flora.js";
import { captureSpecimen } from "./op-capture-specimen.js";
import { collaborateCircle } from "./op-collaborate-circle.js";
import { compareLanes } from "./op-compare-lanes.js";
import { compareTaxa } from "./op-compare-taxa.js";
import { deleteAccount } from "./op-delete-account.js";
import { downloadPack } from "./op-download-pack.js";
import { exportRecords } from "./op-export-records.js";
import { fieldReadiness } from "./op-field-readiness.js";
import { homeModel } from "./op-home-model.js";
import { importKey } from "./op-import-key.js";
import { confirmRecord } from "./op-confirm-record.js";
import { identifySpecimen } from "./op-identify-specimen.js";
import { listDayLogs } from "./op-list-day-logs.js";
import { listFloraPacks } from "./op-list-flora-packs.js";
import { manageAccount } from "./op-manage-account.js";
import { manageCircle } from "./op-manage-circle.js";
import { manageOuting } from "./op-manage-outing.js";
import { manageRecords } from "./op-manage-records.js";
import { mapRecords } from "./op-map-records.js";
import { measureProof } from "./op-measure-proof.js";
import { operatePlatform } from "./op-operate-platform.js";
import { readRecord } from "./op-read-record.js";
import { readSpecies } from "./op-read-species.js";
import { rejectRecord } from "./op-reject-record.js";
import { resolveTie } from "./op-resolve-tie.js";
import { listCircles, listShared, readSharedRecord, rememberCircle } from "./op-shared-reads.js";
import { shareCard } from "./op-share-card.js";
import { shareRecord } from "./op-share-record.js";
import { startDayLog } from "./op-start-day-log.js";
import { syncRecords } from "./op-sync-records.js";
import { withdrawSharing } from "./op-withdraw-sharing.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    capture_specimen: (input, invocation) => captureSpecimen(invocation ?? ctx, input as never),
    identify_specimen: (input, invocation) => identifySpecimen(invocation ?? ctx, input as never),
    resolve_tie: (input, invocation) => resolveTie(invocation ?? ctx, input as never),
    confirm_record: (input, invocation) => confirmRecord(invocation ?? ctx, input as never),
    browse_flora: (input, invocation) => browseFlora(invocation ?? ctx, input as never),
    manage_records: (input, invocation) => manageRecords(invocation ?? ctx, input as never),
    collaborate_circle: (input, invocation) => collaborateCircle(invocation ?? ctx, input as never),
    map_records: (input, invocation) => mapRecords(invocation ?? ctx, input as never),
    manage_outing: (input, invocation) => manageOuting(invocation ?? ctx, input as never),
    export_records: (input, invocation) => exportRecords(invocation ?? ctx, input as never),
    share_card: (input, invocation) => shareCard(invocation ?? ctx, input as never),
    manage_account: (input, invocation) => manageAccount(invocation ?? ctx, input as never),
    delete_account: (input, invocation) => deleteAccount(invocation ?? ctx, input as never),
    import_key: (input, invocation) => importKey(invocation ?? ctx, input as never),
    download_pack: (input, invocation) => downloadPack(invocation ?? ctx, input as never),
    operate_platform: (input, invocation) => operatePlatform(invocation ?? ctx, input as never),
    measure_proof: (input, invocation) => measureProof(invocation ?? ctx, input as never),
    sync_records: (input, invocation) => syncRecords(invocation ?? ctx, input as never),
    field_readiness: (input, invocation) => fieldReadiness(invocation ?? ctx, input as never),
    home_model: (input, invocation) => homeModel(invocation ?? ctx, input as never),
    start_day_log: (input, invocation) => startDayLog(invocation ?? ctx, input as never),
    list_day_logs: (input, invocation) => listDayLogs(invocation ?? ctx, input as never),
    read_record: (input, invocation) => readRecord(invocation ?? ctx, input as never),
    read_species: (input, invocation) => readSpecies(invocation ?? ctx, input as never),
    list_flora_packs: (input, invocation) => listFloraPacks(invocation ?? ctx, input as never),
    manage_circle: (input, invocation) => manageCircle(invocation ?? ctx, input as never),
    compare_lanes: (input, invocation) => compareLanes(invocation ?? ctx, input as never),
    compare_taxa: (input, invocation) => compareTaxa(invocation ?? ctx, input as never),
    reject_record: (input, invocation) => rejectRecord(invocation ?? ctx, input as never),
    share_record: (input, invocation) => shareRecord(invocation ?? ctx, input as never),
    withdraw_sharing: (input, invocation) => withdrawSharing(invocation ?? ctx, input as never),
    list_shared: (input, invocation) => listShared(invocation ?? ctx, input as never),
    read_shared_record: (input, invocation) => readSharedRecord(invocation ?? ctx, input as never),
    remember_circle: (input, invocation) => rememberCircle(invocation ?? ctx, input as never),
    list_circles: (input, invocation) => listCircles(invocation ?? ctx, input as never),
  },
});
