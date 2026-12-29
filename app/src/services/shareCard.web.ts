import { Share } from 'react-native';
import type Svg from 'react-native-svg';

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface BrowserCanvas {
  width: number;
  height: number;
  getContext(type: string): {
    clearRect(x: number, y: number, w: number, h: number): void;
    drawImage(image: unknown, x: number, y: number, w: number, h: number): void;
  } | null;
  toBlob(callback: (blob: Blob | null) => void, type: string): void;
}

interface BrowserEnv {
  document: {
    fonts?: { ready: Promise<unknown> };
    body: { appendChild(node: unknown): void };
    createElement(tag: 'canvas'): BrowserCanvas;
    createElement(tag: 'a'): { href: string; download: string; click(): void; remove(): void };
  };
  navigator: {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title: string }) => Promise<void>;
  };
  Image: new () => {
    onload: (() => void) | null;
    onerror: ((err: unknown) => void) | null;
    src: string;
  };
}

/**
 * Renders raw SVG markup onto a transparent HTML5 canvas, outputs a crisp PNG
 * (preserving transparency for Clear sticker exports), and shares or downloads it.
 */
export async function shareSvgMarkupAsPng(
  markup: string,
  width: number,
  height: number,
  fileName: string,
  dialogTitle: string,
  _fallbackText: string,
): Promise<void> {
  const env = globalThis as unknown as BrowserEnv;
  const canvas = env.document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('IMAGE_UNAVAILABLE');
  await env.document.fonts?.ready?.catch(() => undefined);

  const svgBlob = new Blob([markup], {
    type: 'image/svg+xml;charset=utf-8',
    lastModified: Date.now(),
  });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = new env.Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('IMAGE_UNAVAILABLE'));
      img.src = svgUrl;
    });
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error('IMAGE_UNAVAILABLE'))),
      'image/png',
    ),
  );
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const finalName = safeName.endsWith('.png') ? safeName : `${safeName}.png`;
  const file = new File([blob], finalName, { type: 'image/png' });

  if (env.navigator.canShare?.({ files: [file] }) && env.navigator.share) {
    await env.navigator.share({ files: [file], title: dialogTitle });
    return;
  }

  const pngUrl = URL.createObjectURL(blob);
  try {
    const anchor = env.document.createElement('a');
    anchor.href = pngUrl;
    anchor.download = finalName;
    env.document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
  }
}

export async function shareSvgRefAsPng(
  _svgRef: { current: Svg | null },
  _fileName: string,
  _dialogTitle: string,
  fallbackText: string,
): Promise<void> {
  await Share.share({ message: fallbackText });
}
