// products/herbarium/src/onboarding.ts: the five first-run steps of Herbarium (DP-ONBOARDING).
//
// Every step is detected from the facts the workspace module reports about the device; nothing is ever ticked by
// the person. Route paths and screen ids are fixed here for DP-UI and DP-WEB-02 to DP-WEB-04.
import type { OnboardingDefinition, OnboardingStep } from "@fp/onboarding";

export interface OnboardingFacts {
  keyPack: boolean;
  model: boolean;
  shell: boolean;
  synced: boolean;
  records: number;
  confirmed: number;
}

export const ONBOARDING_STEPS: readonly string[] = [
  "add-a-key",
  "get-the-model",
  "ready-for-the-field",
  "first-record",
  "first-confirmation",
];

export const STEP_LABELS: Readonly<Record<string, string>> = {
  "add-a-key": "Add a key for your flora",
  "get-the-model": "Download the on-device model",
  "ready-for-the-field": "Get ready for the field",
  "first-record": "Capture your first specimen",
  "first-confirmation": "Confirm your first record",
};

export const EMPTY_SENTENCE: (stepLabel: string) => string = (stepLabel: string): string =>
  `Nothing here yet. ${stepLabel} to fill this screen.`;

interface StepSpec {
  id: string;
  skippable: boolean;
  href: string;
  fillsScreens: readonly string[];
  detect: (facts: OnboardingFacts) => boolean;
}

const STEP_SPECS: readonly StepSpec[] = [
  {
    id: "add-a-key",
    skippable: false,
    href: "/dashboard/flora/import",
    fillsScreens: ["flora_browser", "species_page"],
    detect: (facts): boolean => facts.keyPack,
  },
  {
    id: "get-the-model",
    skippable: true,
    href: "/dashboard/ready",
    fillsScreens: [],
    detect: (facts): boolean => facts.model,
  },
  {
    id: "ready-for-the-field",
    skippable: true,
    href: "/dashboard/ready",
    fillsScreens: ["ready_for_field"],
    detect: (facts): boolean => facts.shell && facts.model && facts.keyPack && facts.synced,
  },
  {
    id: "first-record",
    skippable: false,
    href: "/dashboard/capture",
    fillsScreens: ["records_list", "map", "outing_sheet"],
    detect: (facts): boolean => facts.records > 0,
  },
  {
    id: "first-confirmation",
    skippable: false,
    href: "/dashboard/records",
    fillsScreens: ["records_list", "results"],
    detect: (facts): boolean => facts.confirmed > 0,
  },
];

export function definition(facts: () => Promise<OnboardingFacts>): OnboardingDefinition {
  const steps: OnboardingStep[] = STEP_SPECS.map(
    (spec): OnboardingStep => ({
      id: spec.id,
      skippable: spec.skippable,
      href: spec.href,
      fillsScreens: spec.fillsScreens,
      detect: (): Promise<boolean> => facts().then((current) => spec.detect(current)),
    }),
  );
  return { id: "first-outing", steps };
}
