import type { IndividualProgressData } from '@calipartner/core';
import { t } from '@/i18n';
export function progressCard(data: IndividualProgressData, includeWeight: boolean, locale: string) {
  const { calories, steps, workouts, consistency, weight } = data;
  const fmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const date = (d: string) => fmt.format(new Date(d + 'T12:00:00Z'));
  const number = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 0 });
  const count = workouts.total_workouts;
  const logged = calories.logged_days_count;
  const week = consistency.weekly_scores
    .filter((s) => s.week_start_date >= data.start_date && s.week_start_date <= data.end_date)
    .sort((a, b) => b.week_start_date.localeCompare(a.week_start_date))[0];
  const lines = [
    t('progressExtras.heading'),
    date(data.start_date) + ' – ' + date(data.end_date),
    [
      t(count === 1 ? 'progressExtras.oneWorkout' : 'progressExtras.workouts', {
        count: number(count),
      }),
      workouts.total_duration_minutes > 0
        ? t('progressExtras.minutes', { count: number(workouts.total_duration_minutes) })
        : null,
    ]
      .filter(Boolean)
      .join(' · '),
    '',
    t('progressExtras.meals', { logged, total: calories.total_days_in_range }),
  ];
  if (logged > 0)
    lines.push(
      t(
        logged === 1
          ? calories.goal_days_count
            ? 'progressExtras.oneDayMet'
            : 'progressExtras.oneDayOutside'
          : 'progressExtras.goal',
        { count: calories.goal_days_count, logged },
      ),
    );
  if (steps.total_steps > 0 || steps.average_steps > 0)
    lines.push(t('progressExtras.steps', { count: number(steps.average_steps) }));
  if (week)
    lines.push(
      t('progressExtras.week', {
        date: date(week.week_start_date),
        score: number(week.consistency_score),
      }),
    );
  if (includeWeight && weight.total_change_kg != null)
    lines.push(
      t('progressExtras.weight', {
        weight: weight.total_change_kg.toLocaleString(locale, {
          maximumFractionDigits: 1,
          signDisplay: 'exceptZero',
        }),
      }),
    );
  return lines;
}
