import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';

/** Mirrors e2e/helpers/fixtures.ts FixtureSpec (the e2e folder is outside src/ and tsconfig). */
export interface FixtureSpec {
  kind: 'video' | 'image';
  width: number;
  height: number;
  seconds?: number;
  color: string;
  toneHz?: number;
  rotation?: 0 | 90;
}

const FPS = 30;
const SAMPLE_RATE = 48000;

function solidCanvas(width: number, height: number, color: string): OffscreenCanvas {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

function toneBuffer(hz: number, seconds: number): AudioBuffer {
  const length = Math.round(seconds * SAMPLE_RATE);
  const buffer = new AudioBuffer({ length, sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = 0.3 * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE);
  return buffer;
}

/**
 * Builds a test clip or picture in the browser: solid color frames (30 fps) plus an optional sine tone.
 * Video is H.264/AAC in MP4 when the browser can encode H.264 at that size, otherwise VP9/Opus in WebM.
 * Dev/test only (registered on window.__mm).
 */
export async function makeFixture(spec: FixtureSpec): Promise<Blob> {
  const canvas = solidCanvas(spec.width, spec.height, spec.color);
  if (spec.kind === 'image') return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });

  const seconds = spec.seconds ?? 1;
  const useMp4 = await canEncodeVideo('avc', { width: spec.width, height: spec.height });
  const videoCodec = useMp4 ? 'avc' : 'vp9';
  const audioCodec = useMp4 ? 'aac' : 'opus';

  const target = new BufferTarget();
  const output = new Output({ format: useMp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
  const videoSource = new CanvasSource(canvas, { codec: videoCodec, quality: new Quality('medium') });
  output.addVideoTrack(videoSource, { frameRate: FPS, rotation: spec.rotation ?? 0 });

  let audioSource: AudioBufferSource | undefined;
  if (spec.toneHz) {
    if (!(await canEncodeAudio(audioCodec, { numberOfChannels: 1, sampleRate: SAMPLE_RATE }))) {
      throw new Error(`BLOCKED: browser cannot encode ${audioCodec} audio`);
    }
    audioSource = new AudioBufferSource({ codec: audioCodec, quality: new Quality('medium') });
    output.addAudioTrack(audioSource);
  }

  await output.start();
  if (audioSource) await audioSource.add(toneBuffer(spec.toneHz!, seconds));
  const frames = Math.round(seconds * FPS);
  for (let i = 0; i < frames; i++) await videoSource.add(i / FPS, 1 / FPS);
  videoSource.close();
  audioSource?.close();
  await output.finalize();
  return new Blob([target.buffer!], { type: useMp4 ? 'video/mp4' : 'video/webm' });
}

