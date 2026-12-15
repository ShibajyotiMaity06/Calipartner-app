import { expect, it } from 'vitest';
import { persistPhoto, photoUri } from './progressPhotoFiles.web';
it('stores actual browser image bytes in the durable owner row, never a temporary URL', async () => {
  const data = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const stored = await persistPhoto('a', '1', data);
  expect(photoUri('a', stored)).toBe(data);
  await expect(persistPhoto('a', '2', 'https://example.org/remote.jpg')).rejects.toThrow(
    'INVALID_PHOTO',
  );
  expect(() => photoUri('a', 'blob:expired')).toThrow();
});

import { vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createWebDb } from '@/db';
import { openWebStorage } from '@/db/webStorage';
import { getProgressPhotos, saveProgressPhoto, deleteProgressPhoto } from './progressPhotoService';
vi.mock('expo-sqlite', () => ({}));
vi.mock('@/services/accountDataGate', () => ({ beforeAccountWrite: async () => {} }));
vi.mock('./progressPhotoFiles', () => import('./progressPhotoFiles.web'));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: 'owner' } } } }) },
  }),
}));
it('reopens the saved browser vault after a reload and removes the correct photo', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', { getItem: () => null, removeItem: vi.fn() });
  try {
    const photo = {
      id: '1',
      user_id: 'owner',
      photo_uri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      captured_date: '2026-11-17',
      weight_kg: null,
      pose: 'front' as const,
      notes: '',
    };
    const storage = await openWebStorage();
    const first = createWebDb(storage);
    await saveProgressPhoto(first, photo);
    await saveProgressPhoto(first, photo);
    storage.close();
    const reopened = await openWebStorage();
    const db = createWebDb(reopened);
    expect(await getProgressPhotos(db, 'owner')).toEqual([expect.objectContaining(photo)]);
    await deleteProgressPhoto(db, 'owner', '1');
    expect(await getProgressPhotos(db, 'owner')).toEqual([]);
    reopened.close();
  } finally {
    vi.unstubAllGlobals();
  }
});
