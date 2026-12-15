import { Directory, File, Paths } from 'expo-file-system';

function validateOwner(owner: string): void {
  if (!/^[a-z0-9-]+$/i.test(owner)) throw new Error('INVALID_OWNER');
}

function validateId(id: string): void {
  if (!/^[a-z0-9-]+$/i.test(id)) throw new Error('INVALID_ID');
}

function validateStoredName(stored: string): void {
  if (!/^[a-z0-9-]+\.jpg$/i.test(stored)) throw new Error('INVALID_PHOTO');
}

function directory(owner: string) {
  validateOwner(owner);
  const folder = new Directory(Paths.document, 'progress-photos', owner);
  folder.create({ intermediates: true, idempotent: true });
  return folder;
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

export async function persistPhoto(owner: string, id: string, uri: string): Promise<string> {
  validateOwner(owner);
  validateId(id);
  const name = `${id}.jpg`;
  const file = new File(directory(owner), name);
  if (!/^(file:|content:|data:image\/)/i.test(uri)) throw Error('INVALID_PHOTO');
  if (file.exists && file.size > 0) return name;
  try {
    if (uri.startsWith('data:')) {
      file.create({ intermediates: true, overwrite: true });
      file.write(decodeBase64ToBytes(uri));
    } else {
      try {
        await new File(uri).copy(file);
      } catch {
        const response = await fetch(uri);
        if (!response.ok) throw Error('PHOTO_READ_FAILED');
        const bytes = new Uint8Array(await response.arrayBuffer());
        file.create({ intermediates: true, overwrite: true });
        file.write(bytes);
      }
    }
    if (!file.exists || file.size <= 0) throw Error('PHOTO_WRITE_FAILED');
  } catch (error) {
    if (file.exists) file.delete();
    throw error;
  }
  return name;
}

export function photoUri(owner: string, stored: string): string {
  validateOwner(owner);
  validateStoredName(stored);
  return new File(directory(owner), stored).uri;
}

export async function removePhoto(owner: string, stored: string): Promise<void> {
  validateOwner(owner);
  validateStoredName(stored);
  const file = new File(photoUri(owner, stored));
  if (file.exists) file.delete();
}
