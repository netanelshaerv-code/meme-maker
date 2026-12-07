import { describe, it, expect } from 'vitest';
import { layoutFrame, clipDrawRect } from '../../src/render/layout';
import { FONTS, fontStack } from '../../src/render/fonts';

describe('layoutFrame', () => {
  it('bar height is at least 320', () => {
    const l = layoutFrame('whiteBar', 100);
    expect(l.bar?.h).toBe(320);
    expect(l.video).toEqual({ x: 0, y: 320, w: 1080, h: 1600 });
    expect(l.barColor).toBe('#ffffff');
    expect(l.bgColor).toBe('#ffffff');
  });
  it('bar grows with the text and is capped at 960', () => {
    expect(layoutFrame('whiteBar', 300).bar?.h).toBe(444);
    expect(layoutFrame('blackBar', 5000).bar?.h).toBe(960);
    expect(layoutFrame('blackBar', 300).barColor).toBe('#000000');
  });
  it('none has no bar and fills the canvas', () => {
    const l = layoutFrame('none', 500);
    expect(l.bar).toBeNull();
    expect(l.barColor).toBeNull();
    expect(l.video).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(l.bgColor).toBe('#000000');
  });
});

describe('clipDrawRect', () => {
  const video = { x: 0, y: 320, w: 1080, h: 1600 };
  it('fills the width and centers vertically', () => {
    expect(clipDrawRect(1920, 1080, video, { scale: 1, x: 0, y: 0 })).toEqual({
      x: 0,
      y: 320 + (1600 - 607.5) / 2,
      w: 1080,
      h: 607.5,
    });
  });
  it('scales around the video center and offsets', () => {
    const r = clipDrawRect(1920, 1080, video, { scale: 2, x: 10, y: -20 });
    expect(r.w).toBe(2160);
    expect(r.h).toBe(1215);
    expect(r.x + r.w / 2).toBeCloseTo(540 + 10);
    expect(r.y + r.h / 2).toBeCloseTo(320 + 800 - 20);
  });
});

describe('fonts', () => {
  it('has 8 fonts and a fallback stack', () => {
    expect(Object.keys(FONTS)).toHaveLength(8);
    expect(FONTS.heebo.weight).toBe(900);
    expect(fontStack('anton')).toBe('"Anton", "Rubik", "Apple Color Emoji", sans-serif');
  });
});
