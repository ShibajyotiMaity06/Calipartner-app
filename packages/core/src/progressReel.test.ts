import { it, expect } from 'vitest';
import { progressReel } from './progressReel';
const photo = {
  id: '1',
  user_id: 'a',
  captured_date: '2026-01-02',
  photo_uri: 'file:///test',
  created_at: '2026-01-03',
};
it('keeps all owner photos in chronological order with local dates and a 20-photo boundary', () => {
  const earlier = { ...photo, id: '2', captured_date: '2025-12-31' };
  const reel = progressReel([photo, earlier, ...Array(18).fill(photo)], 'a', 'en-US');
  expect(reel.frames).toHaveLength(20);
  expect(reel.frames[0]?.date).toBe('Dec 31, 2025');
  expect(reel.durationMs).toBe(1000);
  expect(progressReel(Array(21).fill(photo), 'a', 'en-US').durationMs).toBe(500);
  expect(() => progressReel([photo], 'b', 'en')).toThrow();
  expect(() => progressReel([], 'a', 'en')).toThrow();
});
