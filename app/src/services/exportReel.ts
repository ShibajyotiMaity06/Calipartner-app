import { requireNativeModule } from 'expo';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import type { ProgressReel } from '@calipartner/core';
export async function exportReel(reel: ProgressReel, verify: () => Promise<void>, title: string) {
  if (!(await Sharing.isAvailableAsync())) throw Error('SHARING_UNAVAILABLE');
  const encoder = requireNativeModule<{
    encode: (uris: string[], dates: string[], duration: number) => Promise<string>;
  }>('ProgressReel');
  const uri = await encoder.encode(
    reel.frames.map((f) => f.uri),
    reel.frames.map((f) => f.date),
    reel.durationMs,
  );
  try {
    await verify();
    await Sharing.shareAsync(uri, {
      mimeType: 'video/mp4',
      UTI: 'public.mpeg-4',
      dialogTitle: title,
    });
  } finally {
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}
