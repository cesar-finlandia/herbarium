import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { importKey } from "./op-import-key.js";
import { listPacks } from "./op-list-packs.js";
import { searchTaxa } from "./op-search-taxa.js";
import { getSpecies } from "./op-get-species.js";
import { browseTree } from "./op-browse-tree.js";
import { packDownloadPlan } from "./op-pack-download-plan.js";
import { nativityAndStatus } from "./op-nativity-and-status.js";
import { traitDiagramData } from "./op-trait-diagram-data.js";
import { ruleSections } from "./op-rule-sections.js";
import { referencePhotos } from "./op-reference-photos.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    import_key: (input, invocation) => importKey(invocation ?? ctx, input as never),
    list_packs: (input, invocation) => listPacks(invocation ?? ctx, input as never),
    search_taxa: (input, invocation) => searchTaxa(invocation ?? ctx, input as never),
    get_species: (input, invocation) => getSpecies(invocation ?? ctx, input as never),
    browse_tree: (input, invocation) => browseTree(invocation ?? ctx, input as never),
    pack_download_plan: (input, invocation) => packDownloadPlan(invocation ?? ctx, input as never),
    nativity_and_status: (input, invocation) =>
      nativityAndStatus(invocation ?? ctx, input as never),
    trait_diagram_data: (input, invocation) => traitDiagramData(invocation ?? ctx, input as never),
    rule_sections: (input, invocation) => ruleSections(invocation ?? ctx, input as never),
    reference_photos: (input, invocation) => referencePhotos(invocation ?? ctx, input as never),
  },
});
