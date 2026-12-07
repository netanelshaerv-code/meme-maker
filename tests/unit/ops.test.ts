import { describe, it, expect } from 'vitest';
import type { Clip, MediaMeta, Project, Settings, TextStyle } from '../../src/model/types';
import { DEFAULT_SETTINGS, DEFAULT_TEXT_STYLE } from '../../src/model/defaults';
import { clipDuration } from '../../src/model/timeline';
import {
  createProject,
  appendMedia,
  trimClip,
  splitAt,
  moveClip,
  removeClip,
  updateClip,
  setTransition,
  addEffect,
  updateEffect,
  removeEffect,
  addText,
  updateText,
  removeText,
  addAudio,
  updateAudio,
  removeAudio,
  duplicateProject,
  mediaIdsOf,
} from '../../src/model/ops';

function clip(id: string, inPoint: number, outPoint: number, speed: number): Clip {
  return {
    id,
    mediaId: 'm1',
    in: inPoint,
    out: outPoint,
    speed,
    volume: 1,
    muted: false,
    transform: { scale: 1, x: 0, y: 0 },
    effects: [],
    transitionToNext: null,
  };
}

function project(clips: Clip[]): Project {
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
  };
}

function meta(over: Partial<MediaMeta> = {}): MediaMeta {
  return {
    id: 'media1',
    kind: 'video',
    name: 'a.mp4',
    mime: 'video/mp4',
    duration: 5,
    width: 1080,
    height: 1920,
    hasAudio: true,
    codec: 'avc1',
    ...over,
  };
}

const TR = { type: 'glitch', duration: 0.5, intensity: 1 } as const;

// A: output 1.5s (source 1..4 at speed 2). B: output 2s.
const A = clip('A', 1, 4, 2);
const B = clip('B', 0, 2, 1);
const AB = project([A, B]);

describe('createProject', () => {
  const now = new Date(2026, 11, 7, 9, 5).getTime();
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    watermark: { text: 'wm', position: 'top-right', opacity: 0.3, enabledByDefault: true },
  };

  it('names the project "ממ " + dd/mm HH:MM in local time', () => {
    const p = createProject('whiteBar', settings, now);
    expect(p.name).toBe('ממ 07/12 09:05');
  });

  it('sets ids, timestamps, template and empty collections', () => {
    const p = createProject('whiteBar', settings, now);
    expect(p.id).toBeTruthy();
    expect(p.createdAt).toBe(now);
    expect(p.updatedAt).toBe(now);
    expect(p.template).toBe('whiteBar');
    expect(p.clips).toEqual([]);
    expect(p.audio).toEqual([]);
  });

  it('bar template creates an empty bar text layer with the default style', () => {
    const p = createProject('blackBar', settings, now);
    expect(p.texts).toHaveLength(1);
    expect(p.texts[0]).toMatchObject({
      content: '',
      area: 'bar',
      x: 540,
      y: 0,
      start: 0,
      end: null,
      style: DEFAULT_TEXT_STYLE.blackBar,
    });
    expect(p.texts[0].id).toBeTruthy();
  });

  it('uses lastStyle.text only when lastStyle.template matches', () => {
    const custom: TextStyle = { ...DEFAULT_TEXT_STYLE.whiteBar, size: 99 };
    const s: Settings = { ...settings, lastStyle: { template: 'whiteBar', text: custom } };
    expect(createProject('whiteBar', s, now).texts[0].style).toEqual(custom);
    expect(createProject('blackBar', s, now).texts[0].style).toEqual(DEFAULT_TEXT_STYLE.blackBar);
  });

  it("template 'none' creates a video-area layer at 540,1500", () => {
    const p = createProject('none', settings, now);
    expect(p.texts[0]).toMatchObject({ area: 'video', x: 540, y: 1500, content: '', start: 0, end: null });
    expect(p.texts[0].style).toEqual(DEFAULT_TEXT_STYLE.none);
  });

  it('copies watermark fields and enables only with non-empty text', () => {
    expect(createProject('none', settings, now).watermark).toEqual({
      enabled: true,
      text: 'wm',
      position: 'top-right',
      opacity: 0.3,
    });
    const empty = { ...settings, watermark: { ...settings.watermark, text: '' } };
    expect(createProject('none', empty, now).watermark.enabled).toBe(false);
    const off = { ...settings, watermark: { ...settings.watermark, enabledByDefault: false } };
    expect(createProject('none', off, now).watermark.enabled).toBe(false);
  });
});

describe('appendMedia', () => {
  it('appends a video clip with in:0, out:duration and defaults', () => {
    const out = appendMedia(project([]), [meta({ id: 'v', duration: 4.2 })]);
    expect(out.clips).toHaveLength(1);
    expect(out.clips[0]).toMatchObject({
      mediaId: 'v',
      in: 0,
      out: 4.2,
      speed: 1,
      volume: 1,
      muted: false,
      transform: { scale: 1, x: 0, y: 0 },
      effects: [],
      transitionToNext: null,
    });
  });

  it('gives images out:3', () => {
    const out = appendMedia(project([]), [meta({ kind: 'image', duration: 0 })]);
    expect(out.clips[0]).toMatchObject({ in: 0, out: 3 });
  });

  it('appends at the end, in order, with fresh ids, without mutating', () => {
    const base = project([A]);
    const out = appendMedia(base, [meta({ id: 'x' }), meta({ id: 'y' })]);
    expect(out.clips.map((c) => c.mediaId)).toEqual(['m1', 'x', 'y']);
    expect(out.clips[1].id).not.toBe(out.clips[2].id);
    expect(base.clips).toHaveLength(1);
  });
});

describe('trimClip', () => {
  const v = project([clip('V', 1, 4, 1)]);

  it("trims the 'in' edge", () => {
    expect(trimClip(v, 'V', 'in', 2, 10).clips[0]).toMatchObject({ in: 2, out: 4 });
  });

  it("trims the 'out' edge", () => {
    expect(trimClip(v, 'V', 'out', 3, 10).clips[0]).toMatchObject({ in: 1, out: 3 });
  });

  it('keeps at least 0.1s of source', () => {
    expect(trimClip(v, 'V', 'in', 9, 10).clips[0].in).toBeCloseTo(3.9);
    expect(trimClip(v, 'V', 'out', 0, 10).clips[0].out).toBeCloseTo(1.1);
  });

  it('clamps to [0, mediaDuration]', () => {
    expect(trimClip(v, 'V', 'in', -5, 10).clips[0].in).toBe(0);
    expect(trimClip(v, 'V', 'out', 99, 10).clips[0].out).toBe(10);
  });

  it('treats mediaDuration 0 as an image and caps out at 30', () => {
    expect(trimClip(v, 'V', 'out', 99, 0).clips[0].out).toBe(30);
    expect(trimClip(v, 'V', 'out', 12, 0).clips[0].out).toBe(12);
  });

  it('returns the same project for an unknown id', () => {
    expect(trimClip(v, 'nope', 'in', 1, 10)).toBe(v);
  });
});

describe('splitAt', () => {
  it('splits A at 0.75 into [{1,2.5},{2.5,4},B]', () => {
    const out = splitAt(AB, 0.75);
    expect(out.clips).toHaveLength(3);
    expect(out.clips.map((c) => [c.in, c.out])).toEqual([
      [1, 2.5],
      [2.5, 4],
      [0, 2],
    ]);
    expect(out.clips[0].id).toBe('A');
    expect(out.clips[1].id).not.toBe('A');
    expect(out.clips[2].id).toBe('B');
    expect(out.clips[1].speed).toBe(2);
  });

  it('is a no-op within 1/30 of a clip edge, and outside the timeline', () => {
    expect(splitAt(AB, 0.01)).toBe(AB);
    expect(splitAt(AB, 0.01)).toEqual(AB);
    expect(splitAt(AB, 1.5 - 0.01)).toBe(AB);
    expect(splitAt(AB, 0)).toBe(AB);
    expect(splitAt(AB, 99)).toBe(AB);
    expect(splitAt(AB, -1)).toBe(AB);
  });

  it('moves transitionToNext to the second part', () => {
    const p = project([{ ...A, transitionToNext: TR }, B]);
    const out = splitAt(p, 0.75);
    expect(out.clips[0].transitionToNext).toBeNull();
    expect(out.clips[1].transitionToNext).toEqual(TR);
  });

  it('assigns effects to the part where they start, trimming the first part', () => {
    const fx = (id: string, start: number, duration: number) => ({
      id,
      type: 'shake' as const,
      start,
      duration,
      intensity: 1,
    });
    const p = project([{ ...A, effects: [fx('e1', 0.5, 0.5), fx('e2', 1, 0.5)] }, B]);
    const out = splitAt(p, 0.75);
    expect(out.clips[0].effects).toEqual([fx('e1', 0.5, 0.25)]);
    expect(out.clips[1].effects).toEqual([fx('e2', 0.25, 0.5)]);
  });

  it('forces the last clip to have no transition when splitting it', () => {
    const p = project([A, { ...B, transitionToNext: TR }]);
    const out = splitAt(p, 1.5 + 1);
    expect(out.clips).toHaveLength(3);
    expect(out.clips[2].transitionToNext).toBeNull();
  });
});

describe('moveClip', () => {
  it('swaps the order', () => {
    expect(moveClip(AB, 'B', -1).clips.map((c) => c.id)).toEqual(['B', 'A']);
    expect(moveClip(AB, 'A', 1).clips.map((c) => c.id)).toEqual(['B', 'A']);
  });

  it('is a no-op at the edges and for unknown ids', () => {
    expect(moveClip(AB, 'A', -1)).toBe(AB);
    expect(moveClip(AB, 'B', 1)).toBe(AB);
    expect(moveClip(AB, 'zzz', 1)).toBe(AB);
  });

  it('clears the transition of whichever clip becomes last', () => {
    const p = project([{ ...A, transitionToNext: TR }, B]);
    const out = moveClip(p, 'A', 1);
    expect(out.clips.map((c) => c.id)).toEqual(['B', 'A']);
    expect(out.clips[1].transitionToNext).toBeNull();
  });
});

describe('removeClip', () => {
  it('removes the clip', () => {
    expect(removeClip(AB, 'A').clips.map((c) => c.id)).toEqual(['B']);
  });

  it('returns the same project for an unknown id', () => {
    expect(removeClip(AB, 'zzz')).toBe(AB);
  });

  it('clears the transition of the new last clip', () => {
    const p = project([A, { ...B, transitionToNext: null }, { ...clip('C', 0, 1, 1) }]);
    const q = project([{ ...p.clips[0] }, { ...p.clips[1], transitionToNext: TR }, p.clips[2]]);
    const out = removeClip(q, 'C');
    expect(out.clips[1].transitionToNext).toBeNull();
  });
});

describe('updateClip', () => {
  it('clamps speed to 0.5-3', () => {
    expect(updateClip(AB, 'A', { speed: 9 }).clips[0].speed).toBe(3);
    expect(updateClip(AB, 'A', { speed: 0 }).clips[0].speed).toBe(0.5);
    expect(updateClip(AB, 'A', { speed: -2 }).clips[0].speed).toBe(0.5);
    expect(updateClip(AB, 'A', { speed: 1.5 }).clips[0].speed).toBe(1.5);
  });

  it('clamps volume to 0-2', () => {
    expect(updateClip(AB, 'A', { volume: 5 }).clips[0].volume).toBe(2);
    expect(updateClip(AB, 'A', { volume: -1 }).clips[0].volume).toBe(0);
  });

  it('sets muted', () => {
    expect(updateClip(AB, 'A', { muted: true }).clips[0].muted).toBe(true);
  });

  it('replaces the whole transform and clamps scale to 0.5-4', () => {
    expect(updateClip(AB, 'A', { transform: { scale: 9, x: 5, y: 6 } }).clips[0].transform).toEqual({
      scale: 4,
      x: 5,
      y: 6,
    });
    expect(updateClip(AB, 'A', { transform: { scale: 0.1, x: 0, y: 0 } }).clips[0].transform.scale).toBe(0.5);
  });

  it('does not touch other clips or mutate the input', () => {
    const out = updateClip(AB, 'A', { speed: 3 });
    expect(out.clips[1]).toBe(B);
    expect(AB.clips[0].speed).toBe(2);
  });

  it('returns the same project for an unknown id', () => {
    expect(updateClip(AB, 'zzz', { speed: 2 })).toBe(AB);
  });
});

describe('setTransition', () => {
  it('sets a transition on a non-last clip', () => {
    expect(setTransition(AB, 'A', TR).clips[0].transitionToNext).toEqual(TR);
  });

  it('is a no-op on the last clip', () => {
    expect(setTransition(AB, 'B', TR)).toBe(AB);
  });

  it('clamps duration to 0.1-1', () => {
    expect(setTransition(AB, 'A', { ...TR, duration: 5 }).clips[0].transitionToNext?.duration).toBe(1);
    expect(setTransition(AB, 'A', { ...TR, duration: 0 }).clips[0].transitionToNext?.duration).toBe(0.1);
  });

  it('clears with null', () => {
    const p = setTransition(AB, 'A', TR);
    expect(setTransition(p, 'A', null).clips[0].transitionToNext).toBeNull();
  });

  it('returns the same project for an unknown id', () => {
    expect(setTransition(AB, 'zzz', TR)).toBe(AB);
  });
});

describe('addEffect', () => {
  const long = project([clip('L', 0, 10, 1)]);

  it('uses default durations per type with intensity 1', () => {
    const get = (type: 'zoomPunch' | 'shake' | 'flash') =>
      addEffect(long, 'L', type, 1).clips[0].effects[0];
    expect(get('zoomPunch')).toMatchObject({ type: 'zoomPunch', start: 1, duration: 1.0, intensity: 1 });
    expect(get('shake')).toMatchObject({ duration: 0.5, intensity: 1 });
    expect(get('flash')).toMatchObject({ duration: 0.4, intensity: 1 });
    expect(get('flash').id).toBeTruthy();
  });

  it('slowZoom lasts until the end of the clip', () => {
    expect(addEffect(long, 'L', 'slowZoom', 3).clips[0].effects[0]).toMatchObject({ start: 3, duration: 7 });
  });

  it('cuts the effect to the clip bounds', () => {
    const e = addEffect(long, 'L', 'zoomPunch', 9.5).clips[0].effects[0];
    expect(e.start).toBe(9.5);
    expect(e.duration).toBeCloseTo(0.5);
    const late = addEffect(long, 'L', 'shake', 50).clips[0].effects[0];
    expect(late.start).toBe(10);
    expect(late.duration).toBe(0);
    expect(addEffect(long, 'L', 'shake', -3).clips[0].effects[0].start).toBe(0);
  });

  it('uses output time (speed-aware) for the clip length', () => {
    // A lasts 1.5s in the output
    const e = addEffect(AB, 'A', 'slowZoom', 0.5).clips[0].effects[0];
    expect(e.duration).toBeCloseTo(clipDuration(A) - 0.5);
  });

  it('returns the same project for an unknown id', () => {
    expect(addEffect(long, 'zzz', 'shake', 0)).toBe(long);
  });
});

describe('updateEffect / removeEffect', () => {
  const base = addEffect(project([clip('L', 0, 10, 1)]), 'L', 'shake', 2);
  const id = base.clips[0].effects[0].id;

  it('updates fields', () => {
    const e = updateEffect(base, 'L', id, { start: 4, duration: 1 }).clips[0].effects[0];
    expect(e).toMatchObject({ id, type: 'shake', start: 4, duration: 1 });
  });

  it('clamps intensity to 0-2', () => {
    expect(updateEffect(base, 'L', id, { intensity: 9 }).clips[0].effects[0].intensity).toBe(2);
    expect(updateEffect(base, 'L', id, { intensity: -1 }).clips[0].effects[0].intensity).toBe(0);
  });

  it('keeps start inside the clip and duration inside the remainder', () => {
    const a = updateEffect(base, 'L', id, { start: 99 }).clips[0].effects[0];
    expect(a.start).toBe(10);
    expect(a.duration).toBe(0);
    const b = updateEffect(base, 'L', id, { start: 8, duration: 50 }).clips[0].effects[0];
    expect(b.start).toBe(8);
    expect(b.duration).toBe(2);
    const c = updateEffect(base, 'L', id, { duration: 50 }).clips[0].effects[0];
    expect(c.duration).toBe(8);
    expect(updateEffect(base, 'L', id, { duration: -1 }).clips[0].effects[0].duration).toBe(0);
  });

  it('returns the same project for unknown clip or effect ids', () => {
    expect(updateEffect(base, 'zzz', id, { intensity: 1 })).toBe(base);
    expect(updateEffect(base, 'L', 'zzz', { intensity: 1 })).toBe(base);
    expect(removeEffect(base, 'zzz', id)).toBe(base);
    expect(removeEffect(base, 'L', 'zzz')).toBe(base);
  });

  it('removes an effect', () => {
    expect(removeEffect(base, 'L', id).clips[0].effects).toEqual([]);
  });
});

describe('text ops', () => {
  const style = DEFAULT_TEXT_STYLE.none;

  it('addText creates an empty layer with the given style', () => {
    const bar = addText(project([]), 'bar', style).texts[0];
    expect(bar).toMatchObject({ content: '', area: 'bar', x: 540, y: 0, start: 0, end: null, style });
    const vid = addText(project([]), 'video', style).texts[0];
    expect(vid).toMatchObject({ area: 'video', x: 540, y: 960 });
    expect(bar.id).not.toBe(vid.id);
  });

  it('updateText shallow merges, keeps the id', () => {
    const p = addText(project([]), 'video', style);
    const id = p.texts[0].id;
    const out = updateText(p, id, { content: 'hi', y: 100 });
    expect(out.texts[0]).toMatchObject({ id, content: 'hi', y: 100, x: 540 });
  });

  it('removeText removes; unknown ids return the same project', () => {
    const p = addText(project([]), 'video', style);
    expect(removeText(p, p.texts[0].id).texts).toEqual([]);
    expect(removeText(p, 'zzz')).toBe(p);
    expect(updateText(p, 'zzz', { content: 'x' })).toBe(p);
  });
});

describe('audio ops', () => {
  const m = meta({ id: 'aud', kind: 'video', duration: 12 });

  it('addAudio creates an item', () => {
    const a = addAudio(project([]), m, 2.5).audio[0];
    expect(a).toMatchObject({ mediaId: 'aud', in: 0, out: 12, start: 2.5, volume: 1 });
    expect(a.id).toBeTruthy();
  });

  it('addAudio clamps negative start to 0', () => {
    expect(addAudio(project([]), m, -4).audio[0].start).toBe(0);
  });

  it('updateAudio shallow merges', () => {
    const p = addAudio(project([]), m, 0);
    const id = p.audio[0].id;
    expect(updateAudio(p, id, { volume: 0.5, start: 3 }).audio[0]).toMatchObject({
      id,
      mediaId: 'aud',
      volume: 0.5,
      start: 3,
    });
  });

  it('removeAudio removes; unknown ids return the same project', () => {
    const p = addAudio(project([]), m, 0);
    expect(removeAudio(p, p.audio[0].id).audio).toEqual([]);
    expect(removeAudio(p, 'zzz')).toBe(p);
    expect(updateAudio(p, 'zzz', { volume: 1 })).toBe(p);
  });
});

describe('duplicateProject', () => {
  function collectIds(p: Project): string[] {
    return [
      p.id,
      ...p.clips.flatMap((c) => [c.id, ...c.effects.map((e) => e.id)]),
      ...p.texts.map((t) => t.id),
      ...p.audio.map((a) => a.id),
    ];
  }

  function rich(): Project {
    let p = project([A, B]);
    p = addEffect(p, 'A', 'shake', 0.2);
    p = addText(p, 'bar', DEFAULT_TEXT_STYLE.whiteBar);
    p = addAudio(p, meta({ id: 'aud' }), 0);
    return { ...p, name: 'ממ 01/01 10:00' };
  }

  it('shares no id with the original', () => {
    const p = rich();
    const copy = duplicateProject(p, 123);
    const orig = new Set(collectIds(p));
    for (const id of collectIds(copy)) expect(orig.has(id)).toBe(false);
    expect(collectIds(copy)).toHaveLength(collectIds(p).length);
  });

  it('keeps mediaIds, appends " (עותק)" and stamps now', () => {
    const p = rich();
    const copy = duplicateProject(p, 123);
    expect(copy.name).toBe('ממ 01/01 10:00 (עותק)');
    expect(copy.createdAt).toBe(123);
    expect(copy.updatedAt).toBe(123);
    expect(copy.clips.map((c) => c.mediaId)).toEqual(p.clips.map((c) => c.mediaId));
    expect(copy.audio[0].mediaId).toBe('aud');
    expect(copy.clips[0].effects[0]).toMatchObject({ type: 'shake', start: 0.2 });
  });

  it('does not mutate the original', () => {
    const p = rich();
    const snapshot = JSON.parse(JSON.stringify(p));
    duplicateProject(p, 1);
    expect(p).toEqual(snapshot);
  });
});

describe('mediaIdsOf', () => {
  it('collects the mediaIds of clips and audio', () => {
    let p = project([A, { ...B, mediaId: 'm2' }]);
    p = addAudio(p, meta({ id: 'aud' }), 0);
    expect(mediaIdsOf(p)).toEqual(new Set(['m1', 'm2', 'aud']));
  });
});

describe('purity', () => {
  it('never mutates its input', () => {
    const snap = JSON.stringify(AB);
    splitAt(AB, 0.75);
    moveClip(AB, 'A', 1);
    removeClip(AB, 'A');
    updateClip(AB, 'A', { speed: 3, transform: { scale: 2, x: 1, y: 1 } });
    setTransition(AB, 'A', TR);
    addEffect(AB, 'A', 'flash', 0);
    trimClip(AB, 'A', 'in', 2, 10);
    appendMedia(AB, [meta()]);
    expect(JSON.stringify(AB)).toBe(snap);
  });
});
