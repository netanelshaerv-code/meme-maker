import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { totalDuration } from '../model/timeline';
import { CANVAS, type MediaMeta, type Project } from '../model/types';
import { ensureFontsLoaded } from '../render/fonts';
import { Compositor } from '../render/gl/compositor';
import { clipDrawRect, layoutFrame, type FrameLayout } from '../render/layout';
import { resolveScene, type Scene } from '../render/scene';
import { barTextHeight, type Measure } from '../render/textLayout';
import { renderOverlay } from '../render/textRaster';
import { loadAudioSegment, planAudio, renderMix } from './audioMix';
import { detectEncoderFullRange, setColrFullRange } from './colorRange';
import { getMediaBlob, getMediaMeta } from './db';
import { ClipFrameReader } from './frames';

/** The browser cannot encode H.264 at 1080x1920 or AAC (the UI shows t.errNoWebCodecs). */
export class ExportUnsupportedError extends Error {
  constructor() {
    super('H.264/AAC encoding is not supported');
    this.name = 'ExportUnsupportedError';
  }
}

const FPS = CANVAS.fps;

async function assertCanEncode(): Promise<void> {
  const [video, audio] = await Promise.all([
    canEncodeVideo('avc', { width: CANVAS.width, height: CANVAS.height }),
    canEncodeAudio('aac'),
  ]);
  if (!video || !audio) throw new ExportUnsupportedError();
}

async function loadMetas(p: Project): Promise<Map<string, MediaMeta>> {
  const metas = new Map<string, MediaMeta>();
  for (const id of new Set(p.clips.map((c) => c.mediaId))) {
    const meta = await getMediaMeta(id);
    if (!meta) throw new Error(`missing media ${id}`);
    metas.set(id, meta);
  }
  return metas;
}

async function loadBlob(id: string): Promise<Blob> {
  const blob = await getMediaBlob(id);
  if (!blob) throw new Error(`missing media ${id}`);
  return blob;
}

/**
 * The scene of every output frame; frame f is at f/30 s. Rounding keeps the last frame at least half a
 * frame before the end, so it always finds a clip.
 */
function resolveFrames(p: Project): Scene[] {
  const count = Math.max(1, Math.round(totalDuration(p) * FPS));
  const scenes: Scene[] = [];
  for (let f = 0; f < count; f++) {
    const scene = resolveScene(p, f / FPS);
    if (!scene) throw new Error('empty project');
    scenes.push(scene);
  }
  return scenes;
}

/** Runs of consecutive frames from the same clip, so only one clip is decoded at a time. */
function groupByClip(scenes: Scene[]): Array<{ first: number; scenes: Scene[] }> {
  const groups: Array<{ first: number; scenes: Scene[] }> = [];
  for (let f = 0; f < scenes.length; ) {
    const first = f;
    while (f < scenes.length && scenes[f].clipIndex === scenes[first].clipIndex) f++;
    groups.push({ first, scenes: scenes.slice(first, f) });
  }
  return groups;
}

/**
 * Texts and watermark on a document canvas (the fonts come from document CSS). It is redrawn, and its
 * version bumped, only when the visible texts or the watermark change.
 */
function createOverlay() {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS.width;
  canvas.height = CANVAS.height;
  const ctx = canvas.getContext('2d')!;
  const measure: Measure = (text, font) => {
    ctx.font = font;
    return ctx.measureText(text).width;
  };
  let key = '';
  let version = 0;
  return {
    canvas,
    measure,
    /** Returns the overlay version for this scene. */
    update(scene: Scene, layout: FrameLayout): number {
      const next = JSON.stringify([scene.texts, scene.watermark]);
      if (next !== key) {
        key = next;
        renderOverlay(ctx, layout, scene.texts, scene.watermark, measure);
        version++;
      }
      return version;
    },
  };
}

/** Renders the project to a 1080x1920 30 fps H.264/AAC MP4 in the browser. */
export async function exportProject(
  p: Project,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  await assertCanEncode();
  // Measured before the export encoder exists: never two encoders at once on the iPhone.
  const fullRange = await detectEncoderFullRange();
  const metas = await loadMetas(p);
  const scenes = resolveFrames(p);
  await ensureFontsLoaded();
  const overlay = createOverlay();
  const layout = layoutFrame(p.template, barTextHeight(p, overlay.measure));
  // The sound lasts exactly as long as the frames, so both tracks end together.
  const mix = await renderMix(planAudio(p, metas), scenes.length / FPS, async (item) =>
    loadAudioSegment(await loadBlob(item.mediaId), item.sourceStart, item.sourceEnd),
  );

  const canvas = new OffscreenCanvas(CANVAS.width, CANVAS.height);
  const compositor = new Compositor(canvas, { scale: 1 });
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  try {
    const videoSource = new CanvasSource(canvas, { codec: 'avc', quality: new Quality('high') });
    output.addVideoTrack(videoSource, { frameRate: FPS });
    const audioSource = mix && new AudioBufferSource({ codec: 'aac', quality: new Quality('medium') });
    if (audioSource) output.addAudioTrack(audioSource);
    await output.start();
    if (audioSource && mix) {
      await audioSource.add(mix);
      audioSource.close();
    }

    for (const group of groupByClip(scenes)) {
      const meta = metas.get(group.scenes[0].mediaId)!;
      const drawRect = clipDrawRect(meta.width, meta.height, layout.video, group.scenes[0].transform);
      const reader = await ClipFrameReader.open(await loadBlob(meta.id), meta);
      try {
        let f = group.first;
        for await (const frame of reader.frames(group.scenes.map((s) => s.sourceTime))) {
          if (signal?.aborted) throw new DOMException('', 'AbortError');
          const scene = scenes[f];
          compositor.draw({
            source: frame.image,
            sourceW: frame.width,
            sourceH: frame.height,
            drawRect,
            fx: scene.fx,
            layout,
            overlay: overlay.canvas,
            overlayVersion: overlay.update(scene, layout),
          });
          await videoSource.add(f / FPS, 1 / FPS);
          f++;
          onProgress(f / scenes.length);
        }
      } finally {
        reader.dispose();
      }
    }
    videoSource.close();
    await output.finalize();
  } catch (e) {
    await output.cancel(); // nothing partial is kept
    throw e;
  } finally {
    compositor.dispose();
  }
  const buffer = target.buffer!;
  setColrFullRange(new Uint8Array(buffer), fullRange);
  return new Blob([buffer], { type: 'video/mp4' });
}
