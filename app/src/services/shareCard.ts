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

  const base64 = await new Promise<string>((resolve, reject) => {
    if (!svgRef.current) return reject(new Error('IMAGE_UNAVAILABLE'));
    svgRef.current.toDataURL(resolve);
  });

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const file = new File(Paths.cache, safeName.endsWith('.png') ? safeName : `${safeName}.png`);
  file.write(base64, { encoding: 'base64' });
  try {
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle });
  } finally {
    try {
      file.delete();
    } catch {
      // non-fatal cache cleanup
    }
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
