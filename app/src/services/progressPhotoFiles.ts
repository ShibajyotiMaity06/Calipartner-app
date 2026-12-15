import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

const WEB_PHOTO_DB = 'calipartner-progress-photos';
const WEB_PHOTO_STORE = 'photos';
const WEB_LOCAL_PREFIX = 'calipartner_photo:';
const webPhotoCache = new Map<string, string>();

function isWebPlatform(): boolean {
  const os = (Platform as { OS?: string } | undefined)?.OS;
  return os === 'web' || typeof Paths?.document === 'undefined';
}

function validateOwner(owner: string): void {
  if (!/^[a-z0-9-]+$/i.test(owner)) throw new Error('INVALID_OWNER');
}

function validateId(id: string): void {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('INVALID_ID');
}

function validateStoredName(stored: string): void {
  if (!/^[a-z0-9-]+\.jpg$/i.test(stored)) throw new Error('INVALID_PHOTO');
}

function cacheKey(owner: string, stored: string): string {
  return `${owner}/${stored}`;
}

function directory(owner: string) {
  validateOwner(owner);
  const folder = new Directory(Paths.document, 'progress-photos', owner);
  folder.create({ intermediates: true, idempotent: true });
  return folder;
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    return (globalThis as unknown as { indexedDB?: IDBFactory }).indexedDB ?? null;
  } catch {
    return null;
  }
}

async function openWebPhotoDb(): Promise<IDBDatabase | null> {
  const factory = getIndexedDbFactory();
  if (!factory) return null;
  return new Promise((resolve) => {
    try {
      const request = factory.open(WEB_PHOTO_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(WEB_PHOTO_STORE)) {
          request.result.createObjectStore(WEB_PHOTO_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeWebPhoto(key: string, dataUrl: string): Promise<void> {
  webPhotoCache.set(key, dataUrl);
  try {
    if (typeof localStorage !== 'undefined' && dataUrl.length < 450_000) {
      localStorage.setItem(WEB_LOCAL_PREFIX + key, dataUrl);
    }
  } catch {
    // Ignore localStorage quota limits when IndexedDB holds the photo.
  }
  const db = await openWebPhotoDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WEB_PHOTO_STORE, 'readwrite');
      tx.objectStore(WEB_PHOTO_STORE).put(dataUrl, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function deleteWebPhoto(key: string): Promise<void> {
  webPhotoCache.delete(key);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(WEB_LOCAL_PREFIX + key);
    }
  } catch {
    // Ignore storage policy error
  }
  const db = await openWebPhotoDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WEB_PHOTO_STORE, 'readwrite');
      tx.objectStore(WEB_PHOTO_STORE).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const Reader = (globalThis as unknown as { FileReader?: typeof FileReader }).FileReader;
    if (!Reader) {
      reject(new Error('FILE_READER_UNAVAILABLE'));
      return;
    }
    const reader = new Reader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error('EMPTY_PHOTO_DATA'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('PHOTO_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

async function normalizeWebPhotoUri(uri: string): Promise<string> {
  if (!uri) throw new Error('INVALID_PHOTO_URI');
  if (uri.startsWith('data:image/')) {
    return uri;
  }
  if (typeof fetch === 'function') {
    const response = await fetch(uri);
    const blob = await response.blob();
    return blobToDataUrl(blob);
  }
  return uri;
}

function decodeBase64ToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function hydrateOwnerPhotos(owner: string): Promise<void> {
  if (!isWebPlatform()) return;
  validateOwner(owner);
  const prefix = `${owner}/`;
  try {
    if (typeof localStorage !== 'undefined') {
      const storagePrefix = WEB_LOCAL_PREFIX + prefix;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(storagePrefix)) {
          const val = localStorage.getItem(k);
          if (val) webPhotoCache.set(k.slice(WEB_LOCAL_PREFIX.length), val);
        }
      }
    }
  } catch {
    // Ignore localStorage restrictions
  }
  const db = await openWebPhotoDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(WEB_PHOTO_STORE, 'readonly');
      const store = tx.objectStore(WEB_PHOTO_STORE);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        const key = String(cursor.key);
        if (key.startsWith(prefix) && typeof cursor.value === 'string') {
          webPhotoCache.set(key, cursor.value);
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function persistPhoto(owner: string, id: string, uri: string): Promise<string> {
  validateOwner(owner);
  validateId(id);
  const name = `${id}.jpg`;
  if (isWebPlatform()) {
    const dataUrl = await normalizeWebPhotoUri(uri);
    await writeWebPhoto(cacheKey(owner, name), dataUrl);
    return name;
  }
  const file = new File(directory(owner), name);
  if (!file.exists) {
    try {
      await new File(uri).copy(file);
    } catch {
      if (uri.startsWith('data:')) {
        file.create({ intermediates: true, overwrite: true });
        file.write(decodeBase64ToBytes(uri));
      } else {
        const response = await fetch(uri);
        const bytes = new Uint8Array(await response.arrayBuffer());
        file.create({ intermediates: true, overwrite: true });
        file.write(bytes);
      }
    }
  }
  return name;
}

export function photoUri(owner: string, stored: string): string {
  validateOwner(owner);
  validateStoredName(stored);
  if (isWebPlatform()) {
    const key = cacheKey(owner, stored);
    const cached = webPhotoCache.get(key);
    if (cached) return cached;
    try {
      if (typeof localStorage !== 'undefined') {
        const fromLocal = localStorage.getItem(WEB_LOCAL_PREFIX + key);
        if (fromLocal) {
          webPhotoCache.set(key, fromLocal);
          return fromLocal;
        }
      }
    } catch {
      // Ignore storage policy error
    }
    return '';
  }
  return new File(directory(owner), stored).uri;
}

export async function removePhoto(owner: string, stored: string): Promise<void> {
  validateOwner(owner);
  validateStoredName(stored);
  if (isWebPlatform()) {
    await deleteWebPhoto(cacheKey(owner, stored));
    return;
  }
  const file = new File(photoUri(owner, stored));
  if (file.exists) file.delete();
}
