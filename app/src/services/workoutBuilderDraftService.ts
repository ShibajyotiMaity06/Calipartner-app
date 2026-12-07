import { secureStoreAdapter } from '@/lib/secureStore';
import type { AiWorkoutInputs, GeneratedPlanDay } from '@calipartner/core';

const DRAFT_KEY_PREFIX = 'calipartner.workout_builder_draft.';

export const RESUMABLE_BUILDER_SCREENS = new Set<string>([
  's11_location',
  's12_preview',
  's13_schedule',
  's14_split',
  's15_experience',
  's16_injuries',
  's17_review',
  's24_custom_plan',
]);

export interface WorkoutBuilderDraft {
  navStack: string[];
  aiInputs: AiWorkoutInputs;
  customPlanName: string;
  customPlanDays: GeneratedPlanDay[];
  updatedAt: string;
}

export function isResumableBuilderScreen(screen: string | undefined): boolean {
  return Boolean(screen && RESUMABLE_BUILDER_SCREENS.has(screen));
}

export async function loadWorkoutBuilderDraft(userId: string): Promise<WorkoutBuilderDraft | null> {
  if (!userId) return null;
  try {
    const raw = await secureStoreAdapter.getItem(`${DRAFT_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkoutBuilderDraft>;
    if (!parsed.aiInputs || !Array.isArray(parsed.navStack)) return null;
    const cleanStack = parsed.navStack.filter(
      (s): s is string => typeof s === 'string' && (s === 'main' || isResumableBuilderScreen(s)),
    );
    const tail = cleanStack[cleanStack.length - 1];
    return {
      navStack: isResumableBuilderScreen(tail) ? cleanStack : ['main'],
      aiInputs: parsed.aiInputs,
      customPlanName:
        typeof parsed.customPlanName === 'string' ? parsed.customPlanName : 'My Custom Plan',
      customPlanDays: Array.isArray(parsed.customPlanDays) ? parsed.customPlanDays : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveWorkoutBuilderDraft(
  userId: string,
  draft: Omit<WorkoutBuilderDraft, 'updatedAt'>,
): Promise<void> {
  if (!userId) return;
  const tail = draft.navStack[draft.navStack.length - 1];
  if (!isResumableBuilderScreen(tail)) return;
  const payload: WorkoutBuilderDraft = {
    ...draft,
    updatedAt: new Date().toISOString(),
  };
  await secureStoreAdapter.setItem(`${DRAFT_KEY_PREFIX}${userId}`, JSON.stringify(payload));
}

export async function clearWorkoutBuilderDraft(userId: string): Promise<void> {
  if (!userId) return;
  await secureStoreAdapter.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
}
