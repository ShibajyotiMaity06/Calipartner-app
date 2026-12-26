import { getSupabase } from '@/lib/supabase';

export interface PartnerPrivacySettings {
  share_weight: boolean;
  share_height: boolean;
  share_nutrition_macros: boolean;
  share_steps: boolean;
  share_water: boolean;
  share_logged_food: boolean;
  share_logged_workouts: boolean;
  share_weight_progress: boolean;
  share_nutrition_progress: boolean;
  share_workout_progress: boolean;
  share_progress_photos: boolean;
}

export interface PartnerLoggedFoodItem {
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
  fiber: number | null;
  local_date: string;
  logged_at: string;
}

export interface PartnerLoggedWorkoutSet {
  set_number: number;
  reps: number | null;
  weight_kg: number | null;
  completed: boolean;
  is_warmup: boolean;
}

export interface PartnerLoggedWorkoutExercise {
  id: string;
  exercise_name: string;
  sets: PartnerLoggedWorkoutSet[];
}

export interface PartnerLoggedWorkoutItem {
  id: string;
  name: string;
  type: string;
  duration_minutes: number;
  local_date: string;
  created_at: string;
  exercises: PartnerLoggedWorkoutExercise[];
}

export interface PartnerProfileDashboardData {
  is_self: boolean;
  local_date: string;
  profile: {
    user_id: string;
    nickname: string;
    username: string;
    goal: string | null;
    weekly_rate_kg: number | null;
    height_cm: number | null;
    current_weight_kg: number | null;
  };
  permissions: PartnerPrivacySettings;
  dashboard: {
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
    steps: {
      count: number;
      target: number;
    } | null;
    water: {
      ml: number;
      target_ml: number;
    } | null;
  };
  logged_food: PartnerLoggedFoodItem[] | null;
  logged_workouts: PartnerLoggedWorkoutItem[] | null;
  weight_progress: {
    starting_weight_kg: number | null;
    current_weight_kg: number | null;
    goal_weight_kg: number | null;
    history: { local_date: string; weight_kg: number }[];
  } | null;
  nutrition_progress:
    | { local_date: string; calories: number; protein: number; carbs: number; fat: number }[]
    | null;
  workout_progress: {
    total_workouts: number;
    workouts_last_30d: number;
    exercises: {
      exercise_name: string;
      sessions: number;
      max_weight_kg: number | null;
      last_date: string;
    }[];
  } | null;
  progress_photos: {
    cloud_sync_supported: boolean;
    items: { id: string; captured_date: string; pose: string }[];
  } | null;
}

export const PARTNER_PRIVACY_KEYS: readonly {
  key: keyof PartnerPrivacySettings;
  label: string;
  description: string;
}[] = [
  {
    key: 'share_nutrition_macros',
    label: 'Nutrition macros',
    description: 'Daily calories, protein, carbs, fat, fiber, and targets.',
  },
  {
    key: 'share_steps',
    label: 'Steps',
    description: 'Daily step count and goal percentage.',
  },
  {
    key: 'share_water',
    label: 'Water intake',
    description: 'Daily water logged and target percentage.',
  },
  {
    key: 'share_logged_food',
    label: 'Logged Food',
    description: 'Food names, portions, calories, macros, and meal times.',
  },
  {
    key: 'share_logged_workouts',
    label: 'Logged Workouts',
    description: 'Workouts, exercise names, sets, reps, weights, and dates.',
  },
  {
    key: 'share_weight_progress',
    label: 'Weight Progress',
    description: 'Starting weight, current weight, goal weight, and graph.',
  },
  {
    key: 'share_nutrition_progress',
    label: 'Nutrition Progress',
    description: 'Recent calorie and macro trends.',
  },
  {
    key: 'share_workout_progress',
    label: 'Workout Progress',
    description: 'Workout frequency and exercise history.',
  },
  {
    key: 'share_progress_photos',
    label: 'Progress Photos',
    description: 'Allow partners to view shared progress photos when synced.',
  },
];

export async function getPartnerPrivacySettings(roomId: string): Promise<PartnerPrivacySettings> {
  const { data, error } = await getSupabase().rpc('get_partner_privacy_settings', {
    p_room_id: roomId,
  });
  if (error || !data) throw error ?? new Error('PRIVACY_LOAD_FAILED');
  return data as PartnerPrivacySettings;
}

export async function setPartnerPrivacySettings(
  roomId: string,
  patch: Partial<PartnerPrivacySettings>,
): Promise<PartnerPrivacySettings> {
  const { data, error } = await getSupabase().rpc('set_partner_privacy_settings', {
    p_room_id: roomId,
    p_settings: patch,
  });
  if (error || !data) throw error ?? new Error('PRIVACY_SAVE_FAILED');
  return data as PartnerPrivacySettings;
}

export async function getPartnerProfileDashboard(
  roomId: string,
  memberId: string,
  localDate?: string,
): Promise<PartnerProfileDashboardData> {
  const { data, error } = await getSupabase().rpc('get_partner_profile_dashboard', {
    p_room_id: roomId,
    p_member_id: memberId,
    p_local_date: localDate ?? null,
  });
  if (error || !data) throw error ?? new Error('PARTNER_PROFILE_LOAD_FAILED');
  return data as PartnerProfileDashboardData;
}
