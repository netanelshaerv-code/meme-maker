import type { ClipTransform, Project, TextLayer, Watermark } from '../model/types';
import { CANVAS } from '../model/types';
import { clipDuration, locate } from '../model/timeline';
import { IDENTITY_FX, combineFx, effectFx, transitionFx, type FrameFx } from './effects';

/** Everything needed to draw one output frame. Used by both the live preview and the export. */
export interface Scene {
  clipIndex: number;
  clipId: string;
  mediaId: string;
  sourceTime: number;
  transform: ClipTransform;
  fx: FrameFx;
  texts: TextLayer[];
  watermark: Watermark | null;
}

/** Half-length of the transition between clip k and clip k + 1 (0 when there is none). */
function transitionHalf(p: Project, k: number): number {
  const tr = p.clips[k]?.transitionToNext;
  if (!tr || k + 1 >= p.clips.length) return 0;
  return Math.max(
    0,
    Math.min(tr.duration / 2, clipDuration(p.clips[k]) / 2, clipDuration(p.clips[k + 1]) / 2),
  );
}

export function resolveScene(p: Project, t: number): Scene | null {
  const loc = locate(p, t);
  if (!loc) return null;
  const { index, local, source } = loc;
  const clip = p.clips[index];
  const frame = Math.round(t * CANVAS.fps);

  let fx: FrameFx = IDENTITY_FX;

  // Leaving this clip: the last `half` seconds before the cut.
  const outHalf = transitionHalf(p, index);
  const outStart = clipDuration(clip) - outHalf;
  if (outHalf > 0 && local >= outStart && clip.transitionToNext) {
    const { type, intensity } = clip.transitionToNext;
    fx = combineFx(fx, transitionFx(type, 'out', (local - outStart) / outHalf, intensity, frame));
  }

  // Entering this clip: the first `half` seconds after the cut.
  const inHalf = index > 0 ? transitionHalf(p, index - 1) : 0;
  const inTr = index > 0 ? p.clips[index - 1].transitionToNext : null;
  if (inHalf > 0 && local < inHalf && inTr) {
    fx = combineFx(fx, transitionFx(inTr.type, 'in', local / inHalf, inTr.intensity, frame));
  }

  for (const e of clip.effects) {
    if (e.duration > 0 && local >= e.start && local < e.start + e.duration) {
      fx = combineFx(fx, effectFx(e.type, local - e.start, e.duration, e.intensity, frame));
    }
  }

  return {
    clipIndex: index,
    clipId: clip.id,
    mediaId: clip.mediaId,
    sourceTime: source,
    transform: clip.transform,
    fx: { ...fx, seed: frame },
    texts: p.texts.filter((x) => x.start <= t && t < (x.end ?? Infinity)),
    watermark: p.watermark.enabled && p.watermark.text !== '' ? p.watermark : null,
  };
}
