import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  type Food,
  type MealSection,
  type QuickNoteCardioItem,
  type QuickNoteFoodItem,
  type QuickNoteItem,
  type QuickNoteWeightItem,
  type QuickNoteWaterItem,
  type QuickNoteWorkoutItem,
  type Units,
} from '@calipartner/core';
import type { LocalDb } from './accountDataService';
import type { SupabaseFunctionsClient } from './aiFoodPhotoService';
import { generateClientUuid, logFoodEntry, saveCustomFood } from './foodService';
import { isDeviceOffline } from './networkService';
import { logWater } from './waterService';
import { logWeight } from './weightService';
import { addExerciseToWorkout, addSetToExercise, createWorkout } from './workoutService';

export class QuickNoteServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'QuickNoteServiceError';
  }
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i] ?? 0;
    const b = i + 1 < len ? (bytes[i + 1] ?? 0) : 0;
    const c = i + 2 < len ? (bytes[i + 2] ?? 0) : 0;
    const triplet = (a << 16) | (b << 8) | c;
    out += BASE64_CHARS[(triplet >> 18) & 63];
    out += BASE64_CHARS[(triplet >> 12) & 63];
    out += i + 1 < len ? BASE64_CHARS[(triplet >> 6) & 63] : '=';
    out += i + 2 < len ? BASE64_CHARS[triplet & 63] : '=';
  }
  return out;
}

export async function readAudioUriAsBase64(uri: string): Promise<{
  base64: string;
  sizeBytes: number;
}> {
  let buffer: ArrayBuffer;
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    buffer = await res.arrayBuffer();
  } else {
    const file = new File(uri);
    buffer = await file.arrayBuffer();
  }
  const bytes = new Uint8Array(buffer);
  return { base64: bytesToBase64(bytes), sizeBytes: bytes.byteLength };
}

async function extractInvokeError(error: {
  message?: string;
  status?: number;
  context?: { status?: number; json?: () => Promise<Record<string, unknown>> };
}): Promise<{ code: string; message: string }> {
  let code = 'SERVER_ERROR';
  let message = error.message || 'Request failed';
  try {
    const json = await error.context?.json?.();
    if (json && typeof json.code === 'string') code = json.code;
    if (json && typeof json.error === 'string') message = json.error;
  } catch {
    // Fallback to generic message
  }
  return { code, message };
}

export async function transcribeVoiceNote(
  supabase: SupabaseFunctionsClient,
  params: { audioBase64: string; mimeType: string; filename?: string },
): Promise<string> {
  if (!supabase.functions?.invoke) {
    throw new QuickNoteServiceError('SERVER_ERROR', 'Voice transcription unavailable.');
  }
  const { data, error } = await supabase.functions.invoke('voice-transcribe', {
    body: {
      audio_base64: params.audioBase64,
      mime_type: params.mimeType,
      filename: params.filename,
    },
  });
  if (error) {
    const parsed = await extractInvokeError(error);
    throw new QuickNoteServiceError(parsed.code, parsed.message);
  }
  const text = typeof data?.text === 'string' ? data.text.trim() : '';
  return text;
}

export async function parseQuickNote(
  supabase: SupabaseFunctionsClient,
  params: {
    text: string;
    mealSection: MealSection;
    localDate: string;
    units: Units;
    requestId?: string;
  },
): Promise<{ items: QuickNoteItem[]; warnings: string[] }> {
  if (!supabase.functions?.invoke) {
    throw new QuickNoteServiceError('SERVER_ERROR', 'Quick note parser unavailable.');
  }
  const { data, error } = await supabase.functions.invoke('quick-note-parse', {
    body: {
      text: params.text.trim(),
      meal_section: params.mealSection,
      local_date: params.localDate,
      units: params.units,
      request_id: params.requestId ?? generateClientUuid(),
    },
  });
  if (error) {
    const parsed = await extractInvokeError(error);
    throw new QuickNoteServiceError(parsed.code, parsed.message);
  }
  const items = Array.isArray(data?.items) ? (data.items as QuickNoteItem[]) : [];
  const warnings = Array.isArray(data?.warnings) ? (data.warnings as string[]) : [];
  return { items, warnings };
}

async function saveFoodItem(
  db: LocalDb,
  userId: string,
  localDate: string,
  item: QuickNoteFoodItem,
  sectionOverride?: MealSection,
): Promise<void> {
  const safeQty = item.quantity > 0 ? item.quantity : 1;
  const perUnitGrams = 100;
  const factor = 1 / safeQty;
  const foodId = generateClientUuid();
  const savedFood: Food = await saveCustomFood(db, userId, {
    id: foodId,
    source: 'user',
    name: item.name,
    owner_id: userId,
    attribution: 'AI Estimate',
    serving_units: [
      { unit: item.unit || 'serving', grams: perUnitGrams },
      { unit: 'g', grams: 1 },
    ],
    calories_per_100g: Math.max(0, Math.round(item.calories * factor)),
    protein_per_100g: Math.max(0, Math.round(item.protein_g * factor * 10) / 10),
    carbs_per_100g: Math.max(0, Math.round(item.carbs_g * factor * 10) / 10),
    fat_per_100g: Math.max(0, Math.round(item.fat_g * factor * 10) / 10),
  });
  await logFoodEntry(db, {
    userId,
    id: generateClientUuid(),
    food: savedFood,
    quantity: safeQty,
    unit: item.unit || 'serving',
    mealSection: sectionOverride ?? item.meal_section,
    localDate,
    source: 'description',
  });
}

async function saveWorkoutsGroup(
  db: LocalDb,
  userId: string,
  localDate: string,
  items: QuickNoteWorkoutItem[],
): Promise<void> {
  if (items.length === 0) return;
  const totalMinutes = items.reduce((sum, item) => sum + (item.duration_minutes || 0), 0);
  const name = items.length === 1 ? items[0]!.exercise_name : 'Voice workout';
  const workout = await createWorkout(db, {
    userId,
    localDate,
    name,
    type: 'strength',
    durationMinutes: Math.max(1, totalMinutes || items.length * 5),
  });
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const exercise = await addExerciseToWorkout(db, workout.id, {
      exerciseName: item.exercise_name,
      orderInWorkout: i + 1,
    });
    for (const s of item.sets) {
      await addSetToExercise(db, exercise.id, {
        reps: s.reps,
        weightKg: s.weight_kg,
        completed: true,
      });
    }
  }
}

async function saveCardioItem(
  db: LocalDb,
  userId: string,
  localDate: string,
  item: QuickNoteCardioItem,
): Promise<void> {
  const lower = item.activity.toLowerCase();
  const workoutType =
    lower.includes('walk') || lower.includes('run') || lower.includes('jog')
      ? 'walk_run'
      : 'cardio';
  const notes = item.distance_km != null ? `${item.distance_km.toFixed(1)} km` : null;
  await createWorkout(db, {
    userId,
    localDate,
    name: item.activity,
    type: workoutType,
    durationMinutes: Math.max(1, item.duration_minutes),
    notes,
  });
}

export async function saveQuickNoteItems(
  db: LocalDb,
  params: {
    userId: string;
    localDate: string;
    items: QuickNoteItem[];
    foodSectionOverride?: MealSection;
  },
): Promise<{ savedCount: number }> {
  if (params.items.length === 0) return { savedCount: 0 };
  if (await isDeviceOffline()) {
    throw new QuickNoteServiceError('NETWORK_UNAVAILABLE', 'Connect to the internet to save.');
  }

  let savedCount = 0;
  const foodItems: QuickNoteFoodItem[] = [];
  const workoutItems: QuickNoteWorkoutItem[] = [];
  const cardioItems: QuickNoteCardioItem[] = [];
  const weightItems: QuickNoteWeightItem[] = [];
  const waterItems: QuickNoteWaterItem[] = [];

  for (const item of params.items) {
    if (item.kind === 'food') foodItems.push(item);
    else if (item.kind === 'workout') workoutItems.push(item);
    else if (item.kind === 'cardio') cardioItems.push(item);
    else if (item.kind === 'weight') weightItems.push(item);
    else if (item.kind === 'water') waterItems.push(item);
  }

  for (const food of foodItems) {
    await saveFoodItem(db, params.userId, params.localDate, food, params.foodSectionOverride);
    savedCount++;
  }

  if (workoutItems.length > 0) {
    await saveWorkoutsGroup(db, params.userId, params.localDate, workoutItems);
    savedCount += workoutItems.length;
  }

  for (const cardio of cardioItems) {
    await saveCardioItem(db, params.userId, params.localDate, cardio);
    savedCount++;
  }

  for (const weight of weightItems) {
    await logWeight(db, params.userId, weight.weight_kg, params.localDate);
    savedCount++;
  }

  for (const water of waterItems) {
    await logWater(db, params.userId, water.amount_ml, params.localDate);
    savedCount++;
  }

  return { savedCount };
}
