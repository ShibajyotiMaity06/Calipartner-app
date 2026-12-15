/** Persist bytes, never a temporary blob URL, in the browser's account-scoped database. */
export async function persistPhoto(_owner: string, _id: string, uri: string): Promise<string> {
  if (!/^(blob:|data:image\/)/i.test(uri)) throw new Error('INVALID_PHOTO');
  const blob = await (await fetch(uri)).blob();
  if (!blob.type.startsWith('image/') || blob.size === 0) throw new Error('INVALID_PHOTO');
  // Web pickers may return the full camera original even with a quality setting.
  if (blob.size > 10000000) {
    const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
    const source = await ImageManipulator.manipulate(uri).renderAsync();
    const scale = Math.min(1, 2048 / Math.max(source.width, source.height));
    const resized = await ImageManipulator.manipulate(source)
      .resize({ width: Math.max(1, Math.round(source.width * scale)) })
      .renderAsync();
    const result = await resized.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.85,
      base64: true,
    });
    if (!result.base64) throw Error('PHOTO_READ_FAILED');
    return 'data:image/jpeg;base64,' + result.base64;
  }
  if (uri.startsWith('data:image/')) return uri;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('PHOTO_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}
export function photoUri(_owner: string, stored: string): string {
  if (!stored.startsWith('data:image/')) throw new Error('INVALID_PHOTO');
  return stored;
}
export async function removePhoto(_owner: string, _stored: string): Promise<void> {
  /* Bytes are removed with the metadata row. */
}
