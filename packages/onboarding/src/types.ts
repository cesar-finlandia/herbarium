import type { Result } from '@fp/kernel';

export interface OnboardingStep {
  id: string;
  skippable: boolean;
  href: string;
  fillsScreens: readonly string[];
  detect(tenantId: string, principalId: string): Promise<boolean>;
}

export interface OnboardingDefinition {
  id: string;
  steps: readonly OnboardingStep[];
}

export interface OnboardingState {
  tenantId: string;
  principalId: string;
  definitionId: string;
  done: readonly string[];
  skipped: readonly string[];
  dismissedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface OnboardingStore {
  get(tenantId: string, principalId: string, definitionId: string): Promise<Result<OnboardingState | null>>;
  save(state: OnboardingState, expectedVersion: number | null): Promise<Result<void>>;
}

export type StepStatus = 'done' | 'skipped' | 'todo';

export interface OnboardingView {
  steps: readonly { id: string; status: StepStatus; href: string; skippable: boolean }[];
  nextStepId: string | null;
  percent: number;
  finished: boolean;
  dismissed: boolean;
  visible: boolean;
}

export const ONBOARDING_LIMITS: { readonly DETECT_TIMEOUT_MS: 2000; readonly MAX_STEPS: 12 } = {
  DETECT_TIMEOUT_MS: 2000,
  MAX_STEPS: 12,
};
