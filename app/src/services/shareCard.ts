import { Share } from 'react-native';
import type Svg from 'react-native-svg';
import { File, Paths } from 'expo-file-system';

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Exports a mounted react-native-svg ref to a temporary PNG and invokes the OS share sheet.
 * Falls back cleanly to plain-text Share if expo-sharing is unavailable.
 */
export async function shareSvgRefAsPng(
  svgRef: { current: Svg | null },
  fileName: string,
  dialogTitle: string,
  fallbackText: string,
): Promise<void> {
  const Sharing = await import('expo-sharing').catch(() => null);
  if (!Sharing || !(await Sharing.isAvailableAsync()) || !svgRef.current) {
    await Share.share({ message: fallbackText });
    return;
  }

  let base64: string;
  try {
    base64 = await new Promise<string>((resolve, reject) => {
      if (!svgRef.current) return reject(new Error('IMAGE_UNAVAILABLE'));
      const timer = setTimeout(() => reject(new Error('IMAGE_TIMEOUT')), 5000);
      try {
        svgRef.current.toDataURL((data) => {
          clearTimeout(timer);
          resolve(data);
        });
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
  } catch {
    await Share.share({ message: fallbackText });
    return;
  }

  const cleanBase64 = base64.replace(/^data:image\/png;base64,/, '').replace(/\s+/g, '');
  const baseName = fileName.replace(/\.png$/i, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueName = `${baseName}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`;
  const file = new File(Paths.cache, uniqueName);
  file.write(cleanBase64, { encoding: 'base64' });
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle });
  } finally {
    // Delay cleanup briefly so Android targets reading FileProvider lazily don't race deletion.
    setTimeout(() => {
      try {
        file.delete();
      } catch {
        // non-fatal cache cleanup
      }
    }, 30000);
  }
}

/** Native callers use shareSvgRefAsPng directly against a mounted SVG ref. */
export async function shareSvgMarkupAsPng(
  _markup: string,
  _width: number,
  _height: number,
  _fileName: string,
  _dialogTitle: string,
  fallbackText: string,
): Promise<void> {
  await Share.share({ message: fallbackText });
}
