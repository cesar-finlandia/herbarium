import { ok, err, makeError } from '@fp/kernel';
import type { Result, Clock } from '@fp/kernel';
import type {
  OnboardingDefinition,
  OnboardingState,
  OnboardingStep,
  OnboardingStore,
  OnboardingView,
  StepStatus,
} from './types.js';
import { ONBOARDING_LIMITS } from './types.js';

export interface Onboarding {
  evaluate(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>>;
  skip(tenantId: string, principalId: string, def: OnboardingDefinition, stepId: string): Promise<Result<OnboardingView>>;
  dismiss(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>>;
  reopen(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>>;
}

const STEP_ID_PATTERN = /^[a-z][a-z0-9-]{1,39}$/;

function invalid(field: string): Result<never> {
  return err(
    makeError({
      class: 'validation',
      code: 'onboarding.invalid_definition',
      userMessage: 'The onboarding setup is not valid.',
      operatorDetail: `invalid_definition: ${field}`,
    }),
  );
}

function validate(def: OnboardingDefinition): Result<void> {
  if (!STEP_ID_PATTERN.test(def.id)) return invalid('id');
  if (def.steps.length < 1 || def.steps.length > ONBOARDING_LIMITS.MAX_STEPS) return invalid('steps.length');
  const seen = new Set<string>();
  for (const step of def.steps) {
    if (!STEP_ID_PATTERN.test(step.id)) return invalid(`steps.id ${step.id}`);
    if (seen.has(step.id)) return invalid(`steps.id duplicate ${step.id}`);
    seen.add(step.id);
    if (!step.href.startsWith('/')) return invalid(`steps.href ${step.id}`);
  }
  return ok(undefined);
}

function withTimeout(run: Promise<boolean>): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ONBOARDING_LIMITS.DETECT_TIMEOUT_MS);
    run.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

function orderDone(def: OnboardingDefinition, done: Set<string>): string[] {
  return def.steps.filter((s) => done.has(s.id)).map((s) => s.id);
}

function buildView(state: OnboardingState, def: OnboardingDefinition): OnboardingView {
  const done = new Set(state.done);
  const skipped = new Set(state.skipped);
  const steps = def.steps.map((s) => ({
    id: s.id,
    status: (done.has(s.id) ? 'done' : skipped.has(s.id) ? 'skipped' : 'todo') as StepStatus,
    href: s.href,
    skippable: s.skippable,
  }));
  const counted = steps.filter((s) => s.status !== 'todo').length;
  const next = steps.find((s) => s.status === 'todo');
  const finished = next === undefined;
  const dismissed = state.dismissedAt !== null;
  return {
    steps,
    nextStepId: next?.id ?? null,
    percent: Math.floor((100 * counted) / def.steps.length),
    finished,
    dismissed,
    visible: !dismissed && !finished,
  };
}

function isConflict(r: Result<unknown>): boolean {
  return r.status === 'error' && r.error.class === 'conflict';
}

function cannotSave(): Result<never> {
  return err(
    makeError({
      class: 'conflict',
      code: 'onboarding.conflict',
      userMessage: 'Onboarding progress changed while saving. Please try again.',
      operatorDetail: 'conflict: store write conflicted twice',
    }),
  );
}

interface Loaded {
  state: OnboardingState;
  isNew: boolean;
  version: number | null;
}

async function load(
  store: OnboardingStore,
  clock: Clock,
  tenantId: string,
  principalId: string,
  def: OnboardingDefinition,
): Promise<{ state: OnboardingState; isNew: boolean } | { error: Result<never> }> {
  const got = await store.get(tenantId, principalId, def.id);
  if (got.status === 'error') return { error: got as unknown as Result<never> };
  const now = clock.now().toISOString();
  if (got.value === null) {
    return {
      state: {
        tenantId,
        principalId,
        definitionId: def.id,
        done: [],
        skipped: [],
        dismissedAt: null,
        finishedAt: null,
        createdAt: now,
        updatedAt: now,
        version: 1,
      },
      isNew: true,
    };
  }
  const ids = new Set(def.steps.map((s) => s.id));
  return {
    state: {
      ...got.value,
      done: got.value.done.filter((id) => ids.has(id)),
      skipped: got.value.skipped.filter((id) => ids.has(id)),
    },
    isNew: false,
  };
}

async function saveRetrying(
  store: OnboardingStore,
  clock: Clock,
  tenantId: string,
  principalId: string,
  def: OnboardingDefinition,
  first: OnboardingState,
  firstIsNew: boolean,
  merge: (fresh: OnboardingState) => OnboardingState,
): Promise<{ state: OnboardingState } | { error: Result<never> }> {
  const stamped: OnboardingState = { ...first, updatedAt: clock.now().toISOString() };
  const once = await store.save(stamped, firstIsNew ? null : (first.version as number));
  if (once.status !== 'error') return { state: { ...stamped, version: firstIsNew ? stamped.version : stamped.version + 1 } };
  if (!isConflict(once)) return { error: once as unknown as Result<never> };
  const reloaded = await load(store, clock, tenantId, principalId, def);
  if ('error' in reloaded) return { error: reloaded.error };
  const merged = merge(reloaded.state);
  const restamped: OnboardingState = { ...merged, updatedAt: clock.now().toISOString() };
  const twice = await store.save(restamped, reloaded.isNew ? null : (reloaded.state.version as number));
  if (twice.status === 'error') return { error: isConflict(twice) ? cannotSave() : (twice as unknown as Result<never>) };
  return { state: { ...restamped, version: reloaded.isNew ? restamped.version : restamped.version + 1 } };
}

export function handoff(view: OnboardingView, def: OnboardingDefinition, screenId: string): string | null {
  const status = new Map(view.steps.map((s) => [s.id, s.status]));
  const found = def.steps.find((s) => status.get(s.id) === 'todo' && s.fillsScreens.includes(screenId));
  return found?.href ?? null;
}

export function createOnboarding(deps: { store: OnboardingStore; clock: Clock }): Onboarding {
  const { store, clock } = deps;

  async function evaluate(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>> {
    const valid = validate(def);
    if (valid.status === 'error') return valid as unknown as Result<OnboardingView>;
    const loaded = await load(store, clock, tenantId, principalId, def);
    if ('error' in loaded) return loaded.error as unknown as Result<OnboardingView>;
    const { state, isNew } = loaded;
    const known = new Set([...state.done, ...state.skipped]);
    const pending = def.steps.filter((s) => !known.has(s.id));
    const found = await Promise.all(
      pending.map((s) => withTimeout(Promise.resolve().then(() => s.detect(tenantId, principalId)))),
    );
    const done = new Set(state.done);
    pending.forEach((s, i) => {
      if (found[i] === true) done.add(s.id);
    });
    let next: OnboardingState = { ...state, done: orderDone(def, done) };
    const finished = def.steps.every((s) => done.has(s.id) || state.skipped.includes(s.id));
    if (finished && next.finishedAt === null) next = { ...next, finishedAt: clock.now().toISOString() };
    const dirty = isNew || next.done.length !== state.done.length || next.finishedAt !== state.finishedAt;
    if (dirty) {
      const saved = await saveRetrying(store, clock, tenantId, principalId, def, next, isNew, (fresh) => {
        const both = new Set([...fresh.done, ...next.done]);
        const mergedDone = orderDone(def, both);
        const mergedFinished = def.steps.every((s) => both.has(s.id) || fresh.skipped.includes(s.id));
        return {
          ...fresh,
          done: mergedDone,
          finishedAt: fresh.finishedAt ?? (mergedFinished ? (next.finishedAt ?? clock.now().toISOString()) : null),
        };
      });
      if ('error' in saved) return saved.error as unknown as Result<OnboardingView>;
      next = saved.state;
    }
    return ok(buildView(next, def));
  }

  async function mutate(
    tenantId: string,
    principalId: string,
    def: OnboardingDefinition,
    apply: (state: OnboardingState) => Result<OnboardingState>,
  ): Promise<Result<OnboardingView>> {
    const valid = validate(def);
    if (valid.status === 'error') return valid as unknown as Result<OnboardingView>;
    const loaded = await load(store, clock, tenantId, principalId, def);
    if ('error' in loaded) return loaded.error as unknown as Result<OnboardingView>;
    const applied = apply(loaded.state);
    if (applied.status === 'error') return applied as unknown as Result<OnboardingView>;
    const skippedSet = new Set(applied.value.skipped);
    const saved = await saveRetrying(store, clock, tenantId, principalId, def, applied.value, loaded.isNew, (fresh) => {
      const again = apply({ ...fresh, done: [...fresh.done], skipped: [...fresh.skipped] });
      if (again.status === 'error') return { ...fresh, skipped: [...new Set([...fresh.skipped, ...skippedSet])] };
      return again.value;
    });
    if ('error' in saved) return saved.error as unknown as Result<OnboardingView>;
    return ok(buildView(saved.state, def));
  }

  function byId(def: OnboardingDefinition, stepId: string): OnboardingStep | undefined {
    return def.steps.find((s) => s.id === stepId);
  }

  return {
    evaluate,
    async skip(tenantId: string, principalId: string, def: OnboardingDefinition, stepId: string): Promise<Result<OnboardingView>> {
      const step = byId(def, stepId);
      if (step === undefined) {
        return err(
          makeError({
            class: 'not_found',
            code: 'onboarding.unknown_step',
            userMessage: 'That onboarding step does not exist.',
            operatorDetail: `unknown_step: ${stepId}`,
          }),
        ) as unknown as Result<OnboardingView>;
      }
      if (!step.skippable) {
        return err(
          makeError({
            class: 'validation',
            code: 'onboarding.step_not_skippable',
            userMessage: 'That onboarding step cannot be skipped.',
            operatorDetail: `step_not_skippable: ${stepId}`,
          }),
        ) as unknown as Result<OnboardingView>;
      }
      return mutate(tenantId, principalId, def, (state) => {
        if (state.done.includes(stepId) || state.skipped.includes(stepId)) return ok(state);
        return ok({ ...state, skipped: [...state.skipped, stepId] });
      });
    },
    async dismiss(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>> {
      return mutate(tenantId, principalId, def, (state) =>
        ok(state.dismissedAt === null ? { ...state, dismissedAt: clock.now().toISOString() } : state),
      );
    },
    async reopen(tenantId: string, principalId: string, def: OnboardingDefinition): Promise<Result<OnboardingView>> {
      return mutate(tenantId, principalId, def, (state) =>
        ok(state.dismissedAt === null ? state : { ...state, dismissedAt: null }),
      );
    },
  };
}
