import { t } from '@/i18n';
const weekdays = [
  'workoutsV1.mon',
  'workoutsV1.tue',
  'workoutsV1.wed',
  'workoutsV1.thu',
  'workoutsV1.fri',
  'workoutsV1.sat',
  'workoutsV1.sun',
] as const;
export function weekdayLabel(weekday: number) {
  const key = weekdays[weekday - 1];
  return key ? t(key) : String(weekday);
}
export function exerciseSummary(count: number, minutes: number) {
  return minutes > 0
    ? t(count === 1 ? 'workoutsV1.oneExerciseMinutes' : 'workoutsV1.exercisesMinutesMeta', {
        exercises: count,
        minutes,
      })
    : t('workoutsV1.workoutCount', { count });
}
