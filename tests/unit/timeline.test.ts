import { describe, it, expect } from 'vitest';
import type { Clip, Project } from '../../src/model/types';
import { clipDuration, clipStarts, totalDuration, locate } from '../../src/model/timeline';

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

const A = clip('A', 1, 4, 2);
const B = clip('B', 0, 2, 1);
const p = project([A, B]);

describe('timeline math', () => {
  it('clipDuration is (out - in) / speed', () => {
    expect(clipDuration(A)).toBe(1.5);
    expect(clipDuration(B)).toBe(2);
  });

  it('clipStarts gives the output start of each clip', () => {
    expect(clipStarts(p)).toEqual([0, 1.5]);
  });

  it('totalDuration is the sum of clip durations', () => {
    expect(totalDuration(p)).toBe(3.5);
  });

  it('locate maps output time to clip index, local time and source time', () => {
    expect(locate(p, 1.0)).toEqual({ index: 0, local: 1.0, source: 3.0 });
    expect(locate(p, 1.5)).toEqual({ index: 1, local: 0, source: 0 });
  });

  it('locate returns null at the end and before the start', () => {
    expect(locate(p, 3.5)).toBeNull();
    expect(locate(p, -0.1)).toBeNull();
  });

  it('an empty project has zero duration', () => {
    expect(totalDuration(project([]))).toBe(0);
  });
});
