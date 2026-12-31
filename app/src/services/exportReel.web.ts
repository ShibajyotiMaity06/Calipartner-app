/// <reference lib="dom" />
import type { ProgressReel } from '@calipartner/core';
import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  canEncodeVideo,
} from 'mediabunny';
import { colors, fonts } from '@calipartner/ui/v1/theme';

export async function encodeReel(reel: ProgressReel) {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('CANVAS_UNAVAILABLE');
  const avc = await canEncodeVideo('avc', {
    width: canvas.width,
    height: canvas.height,
    bitrate: 3500000,
  });
  const target = new BufferTarget();
  const video = new CanvasSource(canvas, { codec: avc ? 'avc' : 'vp9', bitrate: 3500000 });
  const output = new Output({
    target,
    format: avc ? new Mp4OutputFormat() : new WebMOutputFormat(),
  });
  output.addVideoTrack(video);
  await output.start();
  try {
    for (const [index, frame] of reel.frames.entries()) {
      if (!frame.uri.startsWith('data:image/')) throw Error('INVALID_PHOTO');
      const img = document.createElement('img');
      img.src = frame.uri;
      await img.decode();
      const { width: w, height: h } = canvas;
      const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
      const width = img.naturalWidth * scale,
        height = img.naturalHeight * scale;
      ctx.fillStyle = colors.bg0;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, (w - width) / 2, (h - height) / 2, width, height);
      ctx.font = 'bold 42px ' + fonts.bold + ', sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textWidth = ctx.measureText(frame.date).width + 48;
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = colors.bg0;
      ctx.beginPath();
      ctx.roundRect((w - textWidth) / 2, h / 2 - 40, textWidth, 80, 20);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.textHi;
      ctx.fillText(frame.date, w / 2, h / 2);
      await video.add((index * reel.durationMs) / 1000, reel.durationMs / 1000, { keyFrame: true });
    }
    video.close();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => undefined);
    throw error;
  }
  if (!target.buffer) throw Error('VIDEO_EMPTY');
  return new Blob([target.buffer], { type: avc ? 'video/mp4' : 'video/webm' });
}
export async function exportReel(reel: ProgressReel, verify: () => Promise<void>, _title: string) {
  const blob = await encodeReel(reel);
  await verify();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CaliPartner-progress.' + (blob.type === 'video/mp4' ? 'mp4' : 'webm');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
