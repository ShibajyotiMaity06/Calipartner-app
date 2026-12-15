import { beforeEach, describe, expect, it, vi } from 'vitest';

const storageMap = new Map<string, string>();
const webLocalStorage = {
  get length() {
    return storageMap.size;
  },
  key: (i: number) => [...storageMap.keys()][i] ?? null,
  getItem: (k: string) => storageMap.get(k) ?? null,
  setItem: (k: string, v: string) => {
    storageMap.set(k, v);
  },
  removeItem: (k: string) => {
    storageMap.delete(k);
  },
};

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
}));

vi.mock('expo-file-system', () => ({
  Directory: class {},
  File: class {},
  Paths: {},
}));

Object.defineProperty(globalThis, 'localStorage', {
  value: webLocalStorage,
  configurable: true,
});

describe('progressPhotoFiles on web', () => {
  beforeEach(() => {
    storageMap.clear();
    vi.resetModules();
  });

  it('persists data URI photos across reload via hydrateOwnerPhotos and removes them cleanly', async () => {
    const mod1 = await import('./progressPhotoFiles');
    const dataUri = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const stored = await mod1.persistPhoto('user-1', 'photo-1', dataUri);
    expect(stored).toBe('photo-1.jpg');
    expect(mod1.photoUri('user-1', stored)).toBe(dataUri);

    vi.resetModules();
    const mod2 = await import('./progressPhotoFiles');
    await mod2.hydrateOwnerPhotos('user-1');
    expect(mod2.photoUri('user-1', 'photo-1.jpg')).toBe(dataUri);
    expect(() => mod2.photoUri('../bad', 'photo-1.jpg')).toThrow('INVALID_OWNER');

    await mod2.removePhoto('user-1', 'photo-1.jpg');
    expect(mod2.photoUri('user-1', 'photo-1.jpg')).toBe('');
  });
});
