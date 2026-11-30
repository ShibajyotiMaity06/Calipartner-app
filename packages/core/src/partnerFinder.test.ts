import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARTNER_FILTERS,
  filterAndRankPartners,
  goalBadgeLabel,
  preferredTimeLabel,
  type PartnerCandidate,
} from './partnerFinder';

const makeCandidate = (overrides: Partial<PartnerCandidate> = {}): PartnerCandidate => ({
  id: 'p1',
  nickname: 'Jack',
  age: 27,
  city: 'London',
  distance_km: 2.4,
  goal: 'cut',
  training_style: 'Gym',
  preferred_time: 'evening',
  bio: 'Training for a half marathon while leaning out.',
  interests: ['Running', 'Strength'],
  languages: ['English'],
  schedule_text: 'Weekdays, 6:30–8:00 PM',
  relationship: 'none',
  request_id: null,
  ...overrides,
});

describe('Partner Finder deterministic matching', () => {
  it('filters by age range, training style, preferred time, and distance', () => {
    const candidates = [
      makeCandidate({
        id: 'match',
        age: 27,
        training_style: 'Gym',
        preferred_time: 'evening',
        distance_km: 2.4,
      }),
      makeCandidate({
        id: 'too-old',
        age: 50,
        training_style: 'Gym',
        preferred_time: 'evening',
        distance_km: 2.0,
      }),
      makeCandidate({
        id: 'wrong-style',
        age: 28,
        training_style: 'Yoga',
        preferred_time: 'evening',
        distance_km: 3.0,
      }),
      makeCandidate({
        id: 'too-far',
        age: 28,
        training_style: 'Gym',
        preferred_time: 'evening',
        distance_km: 20,
      }),
    ];

    const result = filterAndRankPartners(
      candidates,
      {
        ageMin: 25,
        ageMax: 35,
        trainingStyles: ['Gym'],
        preferredTime: 'evening',
        distanceKm: 10,
      },
      'cut',
    );
    expect(result.map((c) => c.id)).toEqual(['match']);
  });

  it('ranks incoming requests and same-goal closer matches first', () => {
    const result = filterAndRankPartners(
      [
        makeCandidate({ id: 'far-bulk', goal: 'bulk', distance_km: 15, relationship: 'none' }),
        makeCandidate({ id: 'near-cut', goal: 'cut', distance_km: 1.5, relationship: 'none' }),
        makeCandidate({
          id: 'incoming',
          goal: 'maintain',
          distance_km: 8,
          relationship: 'incoming',
        }),
      ],
      DEFAULT_PARTNER_FILTERS,
      'cut',
    );
    expect(result.map((c) => c.id)).toEqual(['incoming', 'near-cut', 'far-bulk']);
  });

  it('formats goal and preferred time badges cleanly', () => {
    expect(goalBadgeLabel('cut')).toBe('Cut goal');
    expect(goalBadgeLabel('bulk')).toBe('Build muscle');
    expect(preferredTimeLabel('evening')).toBe('Evenings');
  });
});
