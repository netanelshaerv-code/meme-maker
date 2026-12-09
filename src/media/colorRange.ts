import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import { CANVAS } from '../model/types';

/**
 * Safari's H.264 encoder writes limited-range YUV (white = 235) but reports fullRange: true, which Mediabunny
 * copies into the MP4 `colr` box, so players show washed-out colours. Edge writes full-range data with the same
 * tag. The fix: measure what the encoder really writes, then set the `colr` flag to match.
 */

/** size (4) + 'colr' (4) + 'nclx' (4) + primaries, transfer, matrix (3 x u16) + flags (1). */
const COLR_NCLX_SIZE = 19;
const FULL_RANGE_BIT = 0x80;
/** Limited range codes white as luma 235, full range as 255. */
const FULL_RANGE_WHITE_MIN = 245;
const YUV_8BIT = /^(I4(20|22|44)A?|NV12)$/;

function isType(bytes: Uint8Array, at: number, type: string): boolean {
  for (let i = 0; i < 4; i++) if (bytes[at + i] !== type.charCodeAt(i)) return false;
  return true;
}

function patchColrBoxes(bytes: Uint8Array, view: DataView, start: number, end: number, fullRange: boolean): number {
  let patched = 0;
  for (let at = start; at + COLR_NCLX_SIZE <= end; at++) {
    if (view.getUint32(at) !== COLR_NCLX_SIZE || !isType(bytes, at + 4, 'colr') || !isType(bytes, at + 8, 'nclx')) {
      continue;
    }
    const flags = at + COLR_NCLX_SIZE - 1;
    bytes[flags] = fullRange ? bytes[flags] | FULL_RANGE_BIT : bytes[flags] & ~FULL_RANGE_BIT;
    patched++;
  }
  return patched;
}

/**
 * Sets the full-range flag of every nclx `colr` box inside the top-level `moov` box, in place. Media data is
 * never scanned. Returns how many boxes were patched.
 */
export function setColrFullRange(bytes: Uint8Array, fullRange: boolean): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let patched = 0;
  for (let at = 0; at + 8 <= bytes.length; ) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      if (at + 16 > bytes.length) break;
      size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12); // 64-bit largesize
      header = 16;
    } else if (size === 0) {
      size = bytes.length - at; // runs to the end of the file
    }
    if (size < header) break; // not a valid box: stop rather than guess
    if (isType(bytes, at + 4, 'moov')) {
      patched += patchColrBoxes(bytes, view, at + header, Math.min(bytes.length, at + size), fullRange);
    }
    at += size;
  }
  return patched;
}

/** Decides from the white sample: limited range codes white as 235, full range as 255. */
export function isFullRangeSample(sample: number): boolean {
  return sample >= FULL_RANGE_WHITE_MIN;
}

export interface EncoderRange {
  fullRange: boolean;
  /** The white level that was read (0-255), or -1 when the measurement failed. */
  sample: number;
  /** yuv: raw luma of an 8-bit YUV frame. rgb: red of the frame drawn to a 2D canvas. error: not measured. */
  via: 'yuv' | 'rgb' | 'error';
}

export interface DetectOptions {
  /** Test only: read the RGB path even when the frame is YUV. Never cached. */
  forceRgb?: boolean;
}

/**
 * An explicit full-range BT.709 colour space instead of the encoder's own tag, which is the wrong one on Safari.
 * Full range keeps the coded white level when the frame is converted to RGB: white Y = 235 stays 235, not 255.
 */
function calibrationDecoderConfig(encoder: VideoDecoderConfig): VideoDecoderConfig {
  return {
    codec: encoder.codec,
    description: encoder.description,
    codedWidth: encoder.codedWidth ?? CANVAS.width,
    codedHeight: encoder.codedHeight ?? CANVAS.height,
    colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true },
  };
}

/** Raw luma (plane 0, before any colour conversion) at the centre of an 8-bit YUV frame. */
async function centreLuma(frame: VideoFrame): Promise<number> {
  const data = new Uint8Array(frame.allocationSize());
  const [luma] = await frame.copyTo(data); // copies the visible rect
  const { width, height } = frame.visibleRect!;
  return data[luma.offset + Math.floor(height / 2) * luma.stride + Math.floor(width / 2)];
}

/** Red at the centre of the frame, drawn to a small 2D canvas: for frames whose planes cannot be read as YUV. */
function centreRed(frame: VideoFrame): number {
  const crop = 8;
  const ctx = new OffscreenCanvas(crop, crop).getContext('2d')!;
  const x = Math.max(0, Math.floor(frame.displayWidth / 2) - crop / 2);
  const y = Math.max(0, Math.floor(frame.displayHeight / 2) - crop / 2);
  ctx.drawImage(frame, x, y, crop, crop, 0, 0, crop, crop);
  return ctx.getImageData(crop / 2, crop / 2, 1, 1).data[0];
}

/** Decodes one H.264 frame and reads its white level at the centre. */
async function centreSample(
  chunk: EncodedVideoChunk,
  encoder: VideoDecoderConfig,
  forceRgb: boolean,
): Promise<Omit<EncoderRange, 'fullRange'>> {
  const frames: VideoFrame[] = [];
  // Errors also reject flush(), which is awaited below.
  const decoder = new VideoDecoder({ output: (f) => frames.push(f), error: () => {} });
  try {
    decoder.configure(calibrationDecoderConfig(encoder));
    decoder.decode(chunk);
    await decoder.flush();
    const frame = frames[0];
    if (!frame) throw new Error('no decoded frame');
    if (!forceRgb && YUV_8BIT.test(frame.format ?? '')) return { sample: await centreLuma(frame), via: 'yuv' };
    return { sample: centreRed(frame), via: 'rgb' };
  } finally {
    for (const f of frames) f.close();
    if (decoder.state !== 'closed') decoder.close();
  }
}

/** Encodes one white 1080x1920 frame exactly as the exporter does and reads back its white level. */
async function encodedWhiteSample(forceRgb: boolean): Promise<Omit<EncoderRange, 'fullRange'>> {
  const canvas = new OffscreenCanvas(CANVAS.width, CANVAS.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);

  const first: { chunk?: EncodedVideoChunk; config?: VideoDecoderConfig } = {};
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality('high'), // as in the exporter
    onEncodedPacket: (packet, meta) => {
      if (first.chunk || !meta?.decoderConfig) return;
      first.chunk = packet.toEncodedVideoChunk();
      first.config = meta.decoderConfig;
    },
  });
  output.addVideoTrack(source, { frameRate: CANVAS.fps });
  try {
    await output.start();
    await source.add(0, 1 / CANVAS.fps);
    source.close();
    await output.finalize();
  } catch (e) {
    await output.cancel();
    throw e;
  }
  if (!first.chunk || !first.config) throw new Error('no encoded frame');
  return centreSample(first.chunk, first.config, forceRgb);
}

function measure(forceRgb: boolean): Promise<EncoderRange> {
  return encodedWhiteSample(forceRgb).then(
    ({ sample, via }) => ({ fullRange: isFullRangeSample(sample), sample, via }),
    (e) => {
      console.warn('Cannot detect the video encoder colour range; keeping the full-range tag.', e);
      return { fullRange: true, sample: -1, via: 'error' };
    },
  );
}

let detection: Promise<EncoderRange> | undefined;

/**
 * What this browser's H.264 encoder writes for canvas frames: full-range or limited-range YUV. A successful
 * measurement is kept for the session. A failed one assumes full range (the tag Mediabunny writes anyway) and is
 * not kept, so the next call measures again.
 */
export function detectEncoderRange(options: DetectOptions = {}): Promise<EncoderRange> {
  if (options.forceRgb) return measure(true);
  detection ??= measure(false).then((range) => {
    if (range.via === 'error') detection = undefined;
    return range;
  });
  return detection;
}

/** Whether this browser's H.264 encoder writes full-range YUV for canvas frames. See detectEncoderRange. */
export async function detectEncoderFullRange(): Promise<boolean> {
  return (await detectEncoderRange()).fullRange;
}
