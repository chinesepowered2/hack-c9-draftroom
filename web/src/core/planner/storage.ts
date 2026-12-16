import { PlanError } from './errors.ts';
import { parsePlanObject } from './serialize.ts';
import { PLAN_VERSION } from './types.ts';
import type { PlanStorage, SeriesPlan } from './types.ts';

export const PLAN_STORAGE_KEY = 'draftroom.plans.v1';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'unknown error';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function readStoredPlans(storage: PlanStorage): readonly SeriesPlan[] {
  let rawText: string | null;
  try {
    rawText = storage.getItem(PLAN_STORAGE_KEY);
  } catch (error) {
    throw new PlanError('STORAGE_ERROR', `Could not read saved plans: ${messageOf(error)}`);
  }
  if (rawText === null) {
    return [];
  }
  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    throw new PlanError(
      'STORAGE_ERROR',
      'Saved plans are corrupted: storage does not contain valid JSON.',
    );
  }
  if (!isRecord(raw)) {
    throw new PlanError('STORAGE_ERROR', 'Saved plans are corrupted: storage root must be an object.');
  }
  const version = raw['version'];
  if (version !== PLAN_VERSION) {
    throw new PlanError(
      'STORAGE_ERROR',
      `Saved plans use an unsupported storage version. Expected version ${PLAN_VERSION}.`,
    );
  }
  const rawPlans = raw['plans'];
  if (!isUnknownArray(rawPlans)) {
    throw new PlanError('STORAGE_ERROR', 'Saved plans are corrupted: "plans" must be an array.');
  }
  const plans: SeriesPlan[] = [];
  const seenIds = new Set<string>();
  for (let index = 0; index < rawPlans.length; index += 1) {
    const item = rawPlans[index];
    let parsed: SeriesPlan;
    try {
      parsed = parsePlanObject(item);
    } catch (error) {
      throw new PlanError(
        'STORAGE_ERROR',
        `Saved plan at index ${index} is invalid: ${messageOf(error)}`,
      );
    }
    if (seenIds.has(parsed.id)) {
      continue;
    }
    seenIds.add(parsed.id);
    plans.push(parsed);
  }
  return plans;
}

function writeStoredPlans(storage: PlanStorage, plans: readonly SeriesPlan[]): void {
  const envelope = { version: PLAN_VERSION, plans };
  try {
    storage.setItem(PLAN_STORAGE_KEY, JSON.stringify(envelope));
  } catch (error) {
    throw new PlanError('STORAGE_ERROR', `Could not write plans to storage: ${messageOf(error)}`);
  }
}

export function listPlans(storage: PlanStorage): readonly SeriesPlan[] {
  return readStoredPlans(storage);
}

export function savePlan(storage: PlanStorage, plan: SeriesPlan): void {
  const validated = parsePlanObject(plan);
  const existing = readStoredPlans(storage);
  const next: SeriesPlan[] = [];
  let replaced = false;
  for (const item of existing) {
    if (item.id !== validated.id) {
      next.push(item);
      continue;
    }
    if (!replaced) {
      next.push(validated);
      replaced = true;
    }
  }
  if (!replaced) {
    next.push(validated);
  }
  writeStoredPlans(storage, next);
}

export function loadPlan(storage: PlanStorage, planId: string): SeriesPlan | null {
  const found = readStoredPlans(storage).find((plan) => plan.id === planId);
  return found ?? null;
}

export function deletePlan(storage: PlanStorage, planId: string): boolean {
  const existing = readStoredPlans(storage);
  const next = existing.filter((plan) => plan.id !== planId);
  if (next.length === existing.length) {
    return false;
  }
  writeStoredPlans(storage, next);
  return true;
}
