import { describe, it, expect } from 'vitest';
import type { Clip, ClipEffect, Project, TextLayer, Transition } from '../../src/model/types';
import { resolveScene } from '../../src/render/scene';
import { IDENTITY_FX } from '../../src/render/effects';

function clip(id: string, inPoint: number, outPoint: number, speed: number, extra: Partial<Clip> = {}): Clip {
  return {
    id,
    mediaId: `media-${id}`,
    in: inPoint,
    out: outPoint,
    speed,
    volume: 1,
    muted: false,
    transform: { scale: 1, x: 0, y: 0 },
    effects: [],
    transitionToNext: null,
    ...extra,
  };
}

function project(clips: Clip[], extra: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'test',
    createdAt: 0,
    updatedAt: 0,
    template: 'none',
    clips,
    texts: [],
    audio: [],
    watermark: { enabled: false, text: '', position: 'bottom-left', opacity: 0.6 },
    ...extra,
  };
}

const flashTr: Transition = { type: 'whiteFlash', duration: 0.3, intensity: 1 };

// A = 1.5 s of output (in 1, out 4, speed 2), B = 2 s. Cut at 1.5.
function ab(tr: Transition | null = flashTr, bOut = 2): Project {
  return project([clip('A', 1, 4, 2, { transitionToNext: tr }), clip('B', 0, bOut, 1)]);
}

function text(id: string, start: number, end: number | null): TextLayer {
  return {
    id,
    content: id,
    style: { font: 'arimo', size: 60, color: '#fff', stroke: null, shadow: false, align: 'center' },
    area: 'video',
    x: 0.5,
    y: 0.5,
    start,
    end,
  };
}

function effect(type: ClipEffect['type'], start: number, duration: number, intensity = 1): ClipEffect {
  return { id: `e-${type}-${start}`, type, start, duration, intensity };
}

describe('resolveScene basics', () => {
  it('returns null out of range', () => {
    expect(resolveScene(ab(), -0.1)).toBeNull();
    expect(resolveScene(ab(), 3.5)).toBeNull();
  });

  it('resolves clip, media and source time, with identity fx and seed from the frame', () => {
    const s = resolveScene(ab(null), 1.0)!;
    expect(s.clipIndex).toBe(0);
    expect(s.clipId).toBe('A');
    expect(s.mediaId).toBe('media-A');
    expect(s.sourceTime).toBe(3.0);
    expect(s.transform).toEqual({ scale: 1, x: 0, y: 0 });
    expect(s.fx).toEqual({ ...IDENTITY_FX, seed: 30 });
  });
});

describe('resolveScene transitions', () => {
  it('t=1.4 is still clip 0 with whiteFlash out phase p=1/3 (flash 1/9)', () => {
    const s = resolveScene(ab(), 1.4)!;
    expect(s.clipIndex).toBe(0);
    expect(s.fx.flash).toBeCloseTo(1 / 9, 5);
  });

  it('t=1.45 is clip 0 with flash > 0.4', () => {
    const s = resolveScene(ab(), 1.45)!;
    expect(s.clipIndex).toBe(0);
    expect(s.fx.flash).toBeGreaterThan(0.4);
  });

  it('t=1.5 is clip 1 with flash exactly 1', () => {
    const s = resolveScene(ab(), 1.5)!;
    expect(s.clipIndex).toBe(1);
    expect(s.fx.flash).toBe(1);
  });

  it('in phase fades out and ends at half', () => {
    expect(resolveScene(ab(), 1.6)!.fx.flash).toBeCloseTo(1 / 9, 5);
    expect(resolveScene(ab(), 1.65)!.fx.flash).toBe(0);
    expect(resolveScene(ab(), 1.3)!.fx.flash).toBe(0);
  });

  it('half is limited by the shorter neighbour (clip B is 0.1 s)', () => {
    const p = ab(flashTr, 0.1);
    expect(resolveScene(p, 1.44)!.fx.flash).toBe(0);
    const s = resolveScene(p, 1.47)!;
    expect(s.clipIndex).toBe(0);
    expect(s.fx.flash).toBeGreaterThan(0);
  });

  it('ignores a transition on the last clip', () => {
    const p = project([clip('A', 0, 1, 1, { transitionToNext: flashTr })]);
    expect(resolveScene(p, 0.95)!.fx.flash).toBe(0);
  });

  it('ignores a zero-duration transition', () => {
    const p = ab({ ...flashTr, duration: 0 });
    expect(resolveScene(p, 1.49)!.fx.flash).toBe(0);
    expect(resolveScene(p, 1.5)!.fx.flash).toBe(0);
  });
});

describe('resolveScene effects', () => {
  it('applies an effect only inside [start, start + duration) in clip-local time', () => {
    const p = project([clip('A', 0, 2, 1, { effects: [effect('flash', 0.5, 0.5)] })]);
    expect(resolveScene(p, 0.49)!.fx.flash).toBe(0);
    expect(resolveScene(p, 0.5)!.fx.flash).toBe(1);
    expect(resolveScene(p, 0.75)!.fx.flash).toBeCloseTo(0.5, 10);
    expect(resolveScene(p, 1.0)!.fx.flash).toBe(0);
  });

  it('an effect starting beyond the clip never fires', () => {
    const p = project([clip('A', 0, 1, 1, { effects: [effect('flash', 5, 1)] })]);
    expect(resolveScene(p, 0.5)!.fx.flash).toBe(0);
  });

  it('combines transition and effects', () => {
    const a = clip('A', 0, 2, 1, {
      transitionToNext: { type: 'zoomShake', duration: 0.4, intensity: 1 },
      effects: [effect('slowZoom', 0, 2)],
    });
    const p = project([a, clip('B', 0, 2, 1)]);
    const s = resolveScene(p, 1.9)!;
    const tr = 1 + 0.35 * ((1.9 - 1.8) / 0.2) ** 3;
    const sz = 1 + 0.15 * (1.9 / 2);
    expect(s.fx.scale).toBeCloseTo(tr * sz, 5);
    expect(s.fx.seed).toBe(57);
  });
});

describe('resolveScene overlays', () => {
  it('text with end: 1 is absent at t=1.2 and present at 0.5', () => {
    const p = project([clip('A', 0, 3, 1)], { texts: [text('t1', 0, 1), text('t2', 1, null)] });
    expect(resolveScene(p, 0.5)!.texts.map((x) => x.id)).toEqual(['t1']);
    expect(resolveScene(p, 1.2)!.texts.map((x) => x.id)).toEqual(['t2']);
  });

  it('watermark is null when disabled or empty, else the project watermark', () => {
    const wm = { enabled: true, text: '@me', position: 'top-left' as const, opacity: 0.5 };
    const on = project([clip('A', 0, 1, 1)], { watermark: wm });
    expect(resolveScene(on, 0.5)!.watermark).toEqual(wm);
    const empty = project([clip('A', 0, 1, 1)], { watermark: { ...wm, text: '' } });
    expect(resolveScene(empty, 0.5)!.watermark).toBeNull();
    const off = project([clip('A', 0, 1, 1)], { watermark: { ...wm, enabled: false } });
    expect(resolveScene(off, 0.5)!.watermark).toBeNull();
  });
});
