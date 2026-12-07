import { describe, it, expect } from 'vitest';
import type { TransitionType } from '../../src/model/types';
import {
  IDENTITY_FX,
  noise,
  transitionFx,
  effectFx,
  combineFx,
} from '../../src/render/effects';

const ALL_TRANSITIONS: TransitionType[] = [
  'zoomShake',
  'trembleZoom',
  'blurZoom',
  'whiteFlash',
  'strobe',
  'glitch',
  'whipLeft',
  'whipRight',
];

describe('noise', () => {
  it('is deterministic and within [-1, 1] for 1000 values', () => {
    for (let n = 0; n < 1000; n++) {
      const v = noise(n);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(noise(n)).toBe(v);
    }
  });

  it('gives varied values for different inputs', () => {
    const values = new Set<number>();
    for (let n = 0; n < 50; n++) values.add(noise(n));
    expect(values.size).toBeGreaterThan(40);
  });
});

describe('IDENTITY_FX', () => {
  it('has scale 1 and everything else 0', () => {
    expect(IDENTITY_FX).toEqual({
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
    });
  });
});

describe('transitionFx', () => {
  it('whiteFlash peaks at the cut from both sides', () => {
    expect(transitionFx('whiteFlash', 'out', 1, 1, 0).flash).toBe(1);
    expect(transitionFx('whiteFlash', 'in', 0, 1, 0).flash).toBe(1);
    expect(transitionFx('whiteFlash', 'in', 1, 1, 0).flash).toBe(0);
    expect(transitionFx('whiteFlash', 'out', 0, 1, 0).flash).toBe(0);
  });

  it('whiteFlash clamps intensity to 1 for flash', () => {
    expect(transitionFx('whiteFlash', 'out', 1, 2, 0).flash).toBe(1);
  });

  it('zoomShake out at p=1 scales by 1.35', () => {
    expect(transitionFx('zoomShake', 'out', 1, 1, 0).scale).toBeCloseTo(1.35, 10);
    expect(transitionFx('zoomShake', 'in', 0, 1, 0).scale).toBeCloseTo(1.35, 10);
    expect(transitionFx('zoomShake', 'in', 1, 1, 0).scale).toBeCloseTo(1, 10);
  });

  it('zoomShake offsets follow noise(frame) and noise(frame + 7919)', () => {
    const fx = transitionFx('zoomShake', 'out', 1, 1, 12);
    expect(fx.offsetX).toBeCloseTo(24 * noise(12), 10);
    expect(fx.offsetY).toBeCloseTo(24 * noise(12 + 7919), 10);
  });

  it('trembleZoom multiplies offsets and rotation by w (R11)', () => {
    const half = transitionFx('trembleZoom', 'out', 0.5, 1, 9);
    expect(half.scale).toBeCloseTo(1.1, 10);
    expect(half.offsetX).toBeCloseTo(10 * 0.5 * noise(9), 10);
    expect(half.offsetY).toBeCloseTo(10 * 0.5 * noise(9 + 7919), 10);
    expect(half.rotation).toBeCloseTo(2 * 0.5 * noise(9 + 31), 10);
    const none = transitionFx('trembleZoom', 'out', 0, 1, 9);
    expect(none.offsetX).toBe(0);
    expect(none.rotation).toBe(0);
  });

  it('blurZoom uses cubic curves (R12)', () => {
    const fx = transitionFx('blurZoom', 'out', 0.5, 1, 0);
    expect(fx.scale).toBeCloseTo(1 + 0.25 * 0.125, 10);
    expect(fx.blur).toBeCloseTo(24 * 0.125, 10);
    const inFx = transitionFx('blurZoom', 'in', 0.5, 1, 0);
    expect(inFx.blur).toBeCloseTo(24 * (1 - 0.875), 10);
  });

  it('glitch sets rgbSplit, glitch and offsetX linearly', () => {
    const fx = transitionFx('glitch', 'out', 0.5, 2, 5);
    expect(fx.rgbSplit).toBeCloseTo(18 * 2 * 0.5, 10);
    expect(fx.glitch).toBeCloseTo(0.5, 10);
    expect(fx.offsetX).toBeCloseTo(30 * 2 * 0.5 * noise(5), 10);
  });

  it('whipLeft out at p=1 offsets by -1080 and in at p=0 by +1080', () => {
    expect(transitionFx('whipLeft', 'out', 1, 1, 0).offsetX).toBe(-1080);
    expect(transitionFx('whipLeft', 'in', 0, 1, 0).offsetX).toBe(1080);
    expect(transitionFx('whipLeft', 'in', 1, 1, 0).offsetX).toBe(0);
  });

  it('whipRight has the opposite sign of whipLeft', () => {
    expect(transitionFx('whipRight', 'out', 1, 1, 0).offsetX).toBe(1080);
    expect(transitionFx('whipRight', 'in', 0, 1, 0).offsetX).toBe(-1080);
    expect(transitionFx('whipRight', 'out', 0, 1, 0)).toEqual(IDENTITY_FX);
  });

  it('whip motion blur uses intensity, offset does not', () => {
    const fx = transitionFx('whipLeft', 'out', 0.5, 2, 0);
    expect(fx.motionBlurX).toBeCloseTo(80 * 2 * 0.5, 10);
    expect(fx.offsetX).toBeCloseTo(-1080 * 0.125, 10);
    const inFx = transitionFx('whipLeft', 'in', 0.25, 1, 0);
    expect(inFx.motionBlurX).toBeCloseTo(80 * 0.75, 10);
  });

  it('strobe flashes on alternating frame pairs and ignores p', () => {
    expect(transitionFx('strobe', 'out', 0.3, 1, 0).flash).toBeCloseTo(0.9, 10);
    expect(transitionFx('strobe', 'out', 0.3, 1, 1).flash).toBeCloseTo(0.9, 10);
    expect(transitionFx('strobe', 'out', 0.3, 1, 2).flash).toBe(0);
    expect(transitionFx('strobe', 'out', 0.3, 1, 3).flash).toBe(0);
    expect(transitionFx('strobe', 'in', 0.9, 1, 4).flash).toBeCloseTo(0.9, 10);
    expect(transitionFx('strobe', 'out', 0.3, 5, 0).flash).toBeCloseTo(0.9, 10);
  });

  it('clamps p into [0, 1]', () => {
    expect(transitionFx('whiteFlash', 'out', 5, 1, 0).flash).toBe(1);
    expect(transitionFx('whiteFlash', 'out', -5, 1, 0).flash).toBe(0);
  });

  it.each(ALL_TRANSITIONS)('%s returns seed === frame in both phases', (type) => {
    expect(transitionFx(type, 'out', 0.5, 1, 77).seed).toBe(77);
    expect(transitionFx(type, 'in', 0.5, 1, 78).seed).toBe(78);
  });
});

describe('effectFx', () => {
  it('zoomPunch ramps to full scale over 0.08 s', () => {
    expect(effectFx('zoomPunch', 0.04, 1, 1, 0).scale).toBeCloseTo(1.15, 10);
    expect(effectFx('zoomPunch', 0.5, 1, 1, 0).scale).toBeCloseTo(1.3, 10);
  });

  it('shake offsets follow noise', () => {
    const fx = effectFx('shake', 0.1, 1, 1, 3);
    expect(fx.offsetX).toBeCloseTo(20 * noise(3), 10);
    expect(fx.offsetY).toBeCloseTo(20 * noise(3 + 7919), 10);
  });

  it('flash fades from Ic to 0', () => {
    expect(effectFx('flash', 0, 0.5, 1, 0).flash).toBe(1);
    expect(effectFx('flash', 0.25, 0.5, 1, 0).flash).toBeCloseTo(0.5, 10);
    expect(effectFx('flash', 0, 0.5, 3, 0).flash).toBe(1);
  });

  it('slowZoom grows linearly over the duration', () => {
    expect(effectFx('slowZoom', 0, 2, 1, 0).scale).toBe(1);
    expect(effectFx('slowZoom', 1, 2, 1, 0).scale).toBeCloseTo(1.075, 10);
    expect(effectFx('slowZoom', 2, 2, 2, 0).scale).toBeCloseTo(1.3, 10);
  });

  it('returns seed === frame', () => {
    expect(effectFx('zoomPunch', 0, 1, 1, 42).seed).toBe(42);
    expect(effectFx('flash', 0, 1, 1, 43).seed).toBe(43);
  });
});

describe('combineFx', () => {
  it('multiplies scale, takes the max flash, adds offsets and takes seed from b', () => {
    const zoom = { ...IDENTITY_FX, scale: 1.2, offsetX: 5, blur: 2, seed: 1 };
    const flash = { ...IDENTITY_FX, scale: 1.5, offsetX: 3, blur: 1, flash: 0.7, glitch: 0.2, seed: 9 };
    const out = combineFx(zoom, flash);
    expect(out.scale).toBeCloseTo(1.8, 10);
    expect(out.offsetX).toBe(8);
    expect(out.blur).toBe(3);
    expect(out.flash).toBe(0.7);
    expect(out.glitch).toBe(0.2);
    expect(out.seed).toBe(9);
    expect(combineFx({ ...IDENTITY_FX, flash: 0.9 }, { ...IDENTITY_FX, flash: 0.3 }).flash).toBe(0.9);
  });

  it('IDENTITY_FX is neutral', () => {
    const fx = { ...IDENTITY_FX, scale: 1.3, rotation: 2, rgbSplit: 4, motionBlurX: 7, seed: 5 };
    expect(combineFx(IDENTITY_FX, fx)).toEqual(fx);
  });
});
