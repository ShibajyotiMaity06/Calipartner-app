import { getSupabase } from '@/lib/supabase';

export type SquadHistoryCategory = 'steps' | 'workout' | 'food' | 'water';

export interface SquadMatrixMember {
  user_id: string;
  username: string;
  display_name: string;
  role: string;
  is_self: boolean;
  avatar_url: string | null;
  goal: string | null;
  weekly_rate_kg: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  steps: { value: number; target: number } | null;
  workout: { completed: number; total: number } | null;
  nutrition: {
    calories: number;
    calorie_target: number;
    protein: number;
    protein_target: number;
    carbs: number;
    carbs_target: number;
    fat: number;
    fat_target: number;
    fiber: number;
  } | null;
  water: { ml: number; target_ml: number } | null;
}

export interface SquadDailyMatrix {
  room_id: string;
  local_date: string;
  members: SquadMatrixMember[];
}

export interface PartnerWorkoutSetDetail {
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
  is_warmup: boolean;
  completed: boolean;
}

export interface PartnerCompletedExercise {
  exercise_name: string;
  workout_id: string;
  workout_type: string;
  sets_count: number;
  reps_sample: number | null;
  weight_kg_sample: number | null;
  sets: PartnerWorkoutSetDetail[];
}

export interface PartnerPendingExercise {
  exercise_name: string;
  target_sets: number | null;
  target_reps: number | null;
  target_weight_kg: number | null;
}

export interface PartnerWorkoutDayData {
  hidden: boolean;
  local_date: string;
  member_name: string;
  completed_count: number;
  total_count: number;
  completed: PartnerCompletedExercise[];
  pending: PartnerPendingExercise[];
}

export interface StepsHistoryData {
  hidden: boolean;
  category: 'steps';
  local_date: string;
  steps?: number;
  target?: number;
  recent_days?: { local_date: string; steps: number; target: number }[];
}

export interface FoodHistoryItem {
  id: string;
  food_name: string;
  brand_name: string | null;
  meal_section: string;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  logged_at: string;
}

export interface FoodHistoryData {
  hidden: boolean;
  category: 'food';
  local_date: string;
  calories?: number;
  calorie_target?: number;
  protein?: number;
  protein_target?: number;
  carbs?: number;
  carbs_target?: number;
  fat?: number;
  fat_target?: number;
  fiber?: number;
  items?: FoodHistoryItem[];
}

export interface WaterHistoryEntry {
  id: string;
  amount_ml: number;
  logged_at: string;
}

export interface WaterHistoryData {
  hidden: boolean;
  category: 'water';
  local_date: string;
  total_ml?: number;
  target_ml?: number;
  entries?: WaterHistoryEntry[];
}

export async function fetchSquadDailyMatrix(
  roomId: string,
  localDate?: string,
): Promise<SquadDailyMatrix> {
  const { data, error } = await getSupabase().rpc('get_squad_daily_matrix', {
    p_room_id: roomId,
    p_local_date: localDate ?? null,
  });
  if (error || !data) throw error ?? new Error('MATRIX_LOAD_FAILED');
  return data as SquadDailyMatrix;
}

export async function fetchPartnerWorkoutDay(
  roomId: string,
  memberId: string,
  localDate?: string,
): Promise<PartnerWorkoutDayData> {
  const { data, error } = await getSupabase().rpc('get_partner_workout_day', {
    p_room_id: roomId,
    p_member_id: memberId,
    p_local_date: localDate ?? null,
  });
  if (error || !data) throw error ?? new Error('WORKOUT_DAY_LOAD_FAILED');
  return data as PartnerWorkoutDayData;
}

export async function fetchSquadMemberHistory<T>(
  roomId: string,
  memberId: string,
  category: SquadHistoryCategory,
  localDate?: string,
): Promise<T> {
  const { data, error } = await getSupabase().rpc('get_squad_member_history', {
    p_room_id: roomId,
    p_member_id: memberId,
    p_category: category,
    p_local_date: localDate ?? null,
  });
  if (error || !data) throw error ?? new Error('HISTORY_LOAD_FAILED');
  return data as T;
}

export function formatShortDateLabel(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number);
  if (!y || !m || !d) return localDate;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function shiftLocalDate(localDate: string, deltaDays: number): string {
  const [y, m, d] = localDate.split('-').map(Number);
  if (!y || !m || !d) return localDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}
