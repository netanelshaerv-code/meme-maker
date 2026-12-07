import type { EffectType, TransitionType } from '../model/types';

/** Everything the compositor needs to know about one frame, beyond the clip's own transform. */
export interface FrameFx {
  scale: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  blur: number;
  motionBlurX: number;
  flash: number;
  rgbSplit: number;
  glitch: number;
  seed: number;
}

export const IDENTITY_FX: FrameFx = {
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  blur: 0,
  motionBlurX: 0,
  flash: 0,
  rgbSplit: 0,
  glitch: 0,
  seed: 0,
};

type Ease = (p: number) => number;

const linear: Ease = (p) => p;
const easeInQuad: Ease = (p) => p * p;
const easeOutQuad: Ease = (p) => 1 - (1 - p) * (1 - p);
const easeInCubic: Ease = (p) => p * p * p;
const easeOutCubic: Ease = (p) => 1 - (1 - p) ** 3;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Deterministic pseudo-random value in [-1, 1]: the first output of mulberry32 seeded with n. */
export function noise(n: number): number {
  let a = ((n >>> 0) + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return 2 * u - 1;
}

function fx(patch: Partial<FrameFx>, frame: number): FrameFx {
  const out = { ...IDENTITY_FX, ...patch, seed: frame };
  // "+ 0" turns a -0 (negative noise times zero weight) into 0
  out.offsetX += 0;
  out.offsetY += 0;
  out.rotation += 0;
  return out;
}

/**
 * Curve of one half of a transition. `out` is the end of the leaving clip, `in` the start of the
 * entering clip. At the cut both halves reach the same peak (w = 1).
 * `p` runs 0..1 through the half window.
 */
export function transitionFx(
  type: TransitionType,
  phase: 'out' | 'in',
  p: number,
  intensity: number,
  frame: number,
): FrameFx {
  const q = clamp01(p);
  const I = intensity;
  const Ic = Math.min(I, 1);
  const weight = (easeOut: Ease, easeIn: Ease): number =>
    phase === 'out' ? easeOut(q) : 1 - easeIn(q);

  switch (type) {
    case 'zoomShake': {
      const w = weight(easeInCubic, easeOutCubic);
      return fx(
        {
          scale: 1 + 0.35 * I * w,
          offsetX: 24 * I * w * noise(frame),
          offsetY: 24 * I * w * noise(frame + 7919),
        },
        frame,
      );
    }
    case 'trembleZoom': {
      const w = weight(linear, linear);
      return fx(
        {
          scale: 1 + 0.2 * I * w,
          offsetX: 10 * I * w * noise(frame),
          offsetY: 10 * I * w * noise(frame + 7919),
          rotation: 2 * I * w * noise(frame + 31),
        },
        frame,
      );
    }
    case 'blurZoom': {
      const w = weight(easeInCubic, easeOutCubic);
      return fx({ scale: 1 + 0.25 * I * w, blur: 24 * I * w }, frame);
    }
    case 'whiteFlash': {
      const w = weight(easeInQuad, easeOutQuad);
      return fx({ flash: Ic * w }, frame);
    }
    case 'strobe':
      return fx({ flash: ((frame >> 1) & 1) === 0 ? 0.9 * Ic : 0 }, frame);
    case 'glitch': {
      const w = weight(linear, linear);
      return fx(
        { rgbSplit: 18 * I * w, glitch: Ic * w, offsetX: 30 * I * w * noise(frame) },
        frame,
      );
    }
    case 'whipLeft':
    case 'whipRight': {
      const sign = type === 'whipLeft' ? 1 : -1;
      const offsetX =
        phase === 'out' ? -1080 * easeInCubic(q) : 1080 * (1 - easeOutCubic(q));
      const motionBlurX = phase === 'out' ? 80 * I * q : 80 * I * (1 - q);
      return fx({ offsetX: sign * offsetX, motionBlurX }, frame);
    }
  }
}

/** Curve of a per-clip effect. `elapsed` and `duration` are in seconds of clip-local output time. */
export function effectFx(
  type: EffectType,
  elapsed: number,
  duration: number,
  intensity: number,
  frame: number,
): FrameFx {
  const I = intensity;
  const Ic = Math.min(I, 1);
  switch (type) {
    case 'zoomPunch':
      return fx({ scale: 1 + 0.3 * I * Math.min(1, elapsed / 0.08) }, frame);
    case 'shake':
      return fx(
        { offsetX: 20 * I * noise(frame), offsetY: 20 * I * noise(frame + 7919) },
        frame,
      );
    case 'flash':
      return fx({ flash: Ic * (1 - elapsed / duration) }, frame);
    case 'slowZoom':
      return fx({ scale: 1 + 0.15 * I * (elapsed / duration) }, frame);
  }
}

/** Scale multiplies; offsets, rotation and blurs add; flash and glitch take the max; seed comes from b. */
export function combineFx(a: FrameFx, b: FrameFx): FrameFx {
  return {
    scale: a.scale * b.scale,
    offsetX: a.offsetX + b.offsetX,
    offsetY: a.offsetY + b.offsetY,
    rotation: a.rotation + b.rotation,
    blur: a.blur + b.blur,
    motionBlurX: a.motionBlurX + b.motionBlurX,
    flash: Math.max(a.flash, b.flash),
    rgbSplit: a.rgbSplit + b.rgbSplit,
    glitch: Math.max(a.glitch, b.glitch),
    seed: b.seed,
  };
}
