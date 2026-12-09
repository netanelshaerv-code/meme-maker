import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSink,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { newId } from '../model/ids';
import type { MediaMeta } from '../model/types';
import { detectEncoderFullRange, setColrFullRange } from './colorRange';
import { putMediaWithThumb } from './db';

const MAX_LONG_SIDE = 1920;
const THUMB_WIDTH = 160;

type ProbedMeta = Omit<MediaMeta, 'id'>;

function isImageFile(file: Blob): boolean {
  return file.type.startsWith('image/');
}

async function probeVideoBlob(blob: Blob): Promise<Omit<ProbedMeta, 'name' | 'mime'>> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video track');
    return {
      kind: 'video',
      // The video track's end, not the container's: an AAC tail can run past the last frame.
      duration: await track.computeDuration(),
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
      hasAudio: !!(await input.getPrimaryAudioTrack()),
      codec: track.codec,
    };
  } finally {
    input.dispose();
  }
}

/** Reads kind, duration, display size (rotation applied), audio presence and codec. Throws if unreadable. */
export async function probeFile(file: File): Promise<ProbedMeta> {
  if (isImageFile(file)) {
    const bitmap = await createImageBitmap(file);
    try {
      return {
        kind: 'image',
        name: file.name,
        mime: file.type,
        duration: 0,
        width: bitmap.width,
        height: bitmap.height,
        hasAudio: false,
        codec: null,
      };
    } finally {
      bitmap.close();
    }
  }
  const probed = await probeVideoBlob(file);
  return { ...probed, name: file.name, mime: file.type || 'video/mp4' };
}

function evenSize(value: number): number {
  return Math.max(2, 2 * Math.round(value / 2));
}

/** Videos whose long side is over 1920 are re-encoded (H.264/MP4) to a 1920 long side; all else is kept as is. */
export async function downscaleIfNeeded(
  file: File,
  meta: ProbedMeta,
): Promise<{ blob: Blob; width: number; height: number }> {
  const longSide = Math.max(meta.width, meta.height);
  if (meta.kind !== 'video' || longSide <= MAX_LONG_SIDE) {
    return { blob: file, width: meta.width, height: meta.height };
  }
  const k = MAX_LONG_SIDE / longSide;
  const width = evenSize(meta.width * k);
  const height = evenSize(meta.height * k);

  // Measured before the conversion's encoder exists.
  const fullRange = await detectEncoderFullRange();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const target = new BufferTarget();
    const conversion = await Conversion.init({
      input,
      output: new Output({ format: new Mp4OutputFormat(), target }),
      video: { width, height, fit: 'fill', codec: 'avc' },
    });
    if (!conversion.isValid) throw new Error('video cannot be converted on this device');
    await conversion.execute();
    const buffer = target.buffer!;
    setColrFullRange(new Uint8Array(buffer), fullRange);
    return { blob: new Blob([buffer], { type: 'video/mp4' }), width, height };
  } finally {
    input.dispose();
  }
}

async function canvasToJpeg(source: CanvasImageSource, width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
}

/** JPEG thumbnail, 160 px wide, aspect ratio kept. Videos use their first frame. */
export async function makeThumbnail(blob: Blob, kind: 'video' | 'image'): Promise<Blob> {
  if (kind === 'image') {
    const bitmap = await createImageBitmap(blob);
    try {
      return await canvasToJpeg(bitmap, THUMB_WIDTH, Math.max(1, Math.round((bitmap.height * THUMB_WIDTH) / bitmap.width)));
    } finally {
      bitmap.close();
    }
  }
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('no video track');
    const sink = new CanvasSink(track, { width: THUMB_WIDTH });
    const frame = await sink.getCanvas(await track.getFirstTimestamp());
    if (!frame) throw new Error('no first frame');
    const { width, height } = frame.canvas;
    return await canvasToJpeg(frame.canvas, width, height);
  } finally {
    input.dispose();
  }
}

/** Imports one file at a time (iPhone memory): probe, downscale, store, thumbnail. Returns metas in input order. */
export async function importFiles(
  files: File[],
  onProgress?: (done: number, total: number) => void,
): Promise<MediaMeta[]> {
  const result: MediaMeta[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    let probed: ProbedMeta;
    let blob: Blob;
    try {
      probed = await probeFile(file);
      blob = file;
      if (probed.kind === 'video') {
        const scaled = await downscaleIfNeeded(file, probed);
        if (scaled.blob !== file) {
          // The re-probed output is the source of truth for what is stored.
          blob = scaled.blob;
          probed = { ...probed, ...(await probeVideoBlob(blob)), mime: 'video/mp4' };
        }
      }
    } catch (e) {
      throw new Error(`Cannot import "${file.name}": ${e instanceof Error ? e.message : String(e)}`);
    }

    // The thumbnail is made before any write, so a failure here leaves nothing in the db.
    let thumb: Blob;
    try {
      thumb = await makeThumbnail(blob, probed.kind);
    } catch (e) {
      throw new Error(`Cannot import "${file.name}": ${e instanceof Error ? e.message : String(e)}`);
    }
    const meta: MediaMeta = { id: newId(), ...probed };
    await putMediaWithThumb(meta, blob, thumb); // StorageFullError propagates to the caller

    result.push(meta);
    onProgress?.(i + 1, files.length);
  }
  return result;
}
