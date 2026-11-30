import type { Goal } from './types';

export type PreferredTrainingTime = 'morning' | 'evening' | 'either';

export interface PartnerFinderFilters {
  ageMin: number;
  ageMax: number;
  trainingStyles: string[];
  preferredTime: PreferredTrainingTime;
  distanceKm: number | null;
}

export interface PartnerCandidate {
  id: string;
  nickname: string;
  age: number | null;
  city: string | null;
  distance_km: number | null;
  goal: Goal | null;
  training_style: string;
  preferred_time: PreferredTrainingTime;
  bio: string;
  interests: string[];
  languages: string[];
  schedule_text: string;
  relationship: 'none' | 'incoming' | 'outgoing' | 'friends';
  request_id: string | null;
}

export const DEFAULT_PARTNER_FILTERS: PartnerFinderFilters = {
  ageMin: 20,
  ageMax: 45,
  trainingStyles: [],
  preferredTime: 'either',
  distanceKm: null,
};

export function goalBadgeLabel(goal: Goal | null | undefined): string {
  if (goal === 'cut') return 'Cut goal';
  if (goal === 'bulk') return 'Build muscle';
  if (goal === 'maintain') return 'Maintain';
  return 'Fitness goal';
}

export function preferredTimeLabel(
  time: PreferredTrainingTime | string | null | undefined,
): string {
  if (time === 'morning') return 'Mornings';
  if (time === 'evening') return 'Evenings';
  return 'Flexible';
}

/** Deterministic filter + compatibility scorer for Partner Finder (never uses AI). */
export function filterAndRankPartners(
  candidates: readonly PartnerCandidate[],
  filters: PartnerFinderFilters,
  viewerGoal?: Goal | null,
): PartnerCandidate[] {
  const stylesLower = new Set(filters.trainingStyles.map((s) => s.toLowerCase().trim()));
  const filtered = candidates.filter((c) => {
    if (c.age !== null && (c.age < filters.ageMin || c.age > filters.ageMax)) return false;
    if (stylesLower.size > 0 && !stylesLower.has(c.training_style.toLowerCase().trim())) {
      return false;
    }
    if (
      filters.preferredTime !== 'either' &&
      c.preferred_time !== 'either' &&
      c.preferred_time !== filters.preferredTime
    ) {
      return false;
    }
    if (
      filters.distanceKm !== null &&
      c.distance_km !== null &&
      c.distance_km > filters.distanceKm
    ) {
      return false;
    }
    return true;
  });

  const score = (c: PartnerCandidate): number => {
    let pts = 0;
    if (c.relationship === 'incoming') pts += 50;
    if (viewerGoal && c.goal === viewerGoal) pts += 30;
    if (filters.preferredTime !== 'either' && c.preferred_time === filters.preferredTime) pts += 15;
    if (c.distance_km !== null) pts += Math.max(0, 20 - Math.min(20, c.distance_km));
    if (c.bio.trim().length > 0) pts += 5;
    return pts;
  };

  return [...filtered].sort((a, b) => score(b) - score(a));
}
