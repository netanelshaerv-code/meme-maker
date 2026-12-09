import { describe, it, expect } from 'vitest';
import { detectDirection, wrapText, fitTextLayer, barTextHeight, type Measure } from '../../src/render/textLayout';
import { renderOverlay } from '../../src/render/textRaster';
import { layoutFrame } from '../../src/render/layout';
import { DEFAULT_TEXT_STYLE } from '../../src/model/defaults';
import type { Project, TextLayer } from '../../src/model/types';

const measure: Measure = (s, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
  return [...s].length * size * 0.5;
};
const m10: Measure = (s) => [...s].length * 10;

function layer(extra: Partial<TextLayer> = {}): TextLayer {
  return {
    id: 'l',
    content: 'hello',
    style: { ...DEFAULT_TEXT_STYLE.whiteBar },
    area: 'bar',
    x: 540,
    y: 960,
    start: 0,
    end: null,
    ...extra,
  };
}
function project(texts: TextLayer[]): Project {
  return {
    id: 'p',
    name: 't',
    createdAt: 0,
    updatedAt: 0,
    template: 'whiteBar',
    clips: [],
    texts,
    audio: [],
    watermark: { enabled: false, text: '', position: 'bottom-left', opacity: 0.6 },
  };
}

describe('detectDirection', () => {
  it('first strong character decides', () => {
    expect(detectDirection('שלום world')).toBe('rtl');
    expect(detectDirection('lol שלום')).toBe('ltr');
  });
  it('no strong character defaults to rtl', () => {
    expect(detectDirection('😭 123 !')).toBe('rtl');
    expect(detectDirection('')).toBe('rtl');
  });
});

describe('wrapText', () => {
  it('breaks greedily on spaces', () => {
    expect(wrapText('a b c d', 30, '10px x', m10)).toEqual(['a b', 'c d']);
  });
  it('keeps explicit newlines', () => {
    expect(wrapText('a\nb', 100, '10px x', m10)).toEqual(['a', 'b']);
  });
  it('breaks a long word between letters', () => {
    expect(wrapText('abcdefgh', 30, '10px x', m10)).toEqual(['abc', 'def', 'gh']);
  });
  it('does not split emoji graphemes', () => {
    const lines = wrapText('😭😭😭😭😭', 20, '10px x', (s) => [...new Intl.Segmenter().segment(s)].length * 10);
    expect(lines).toEqual(['😭😭', '😭😭', '😭']);
    const family = '👨‍👩‍👧';
    const l2 = wrapText(family + family + family, 20, '10px x', (s) => [...new Intl.Segmenter().segment(s)].length * 10);
    expect(l2).toEqual([family + family, family]);
  });
});

describe('fitTextLayer', () => {
  it('shrinks long text but not below 28', () => {
    const content = Array.from({ length: 300 }, () => 'word').join(' ');
    const r = fitTextLayer(layer({ content }), 960, 816, measure);
    expect(r.size).toBeLessThan(64);
    expect(r.size).toBeGreaterThanOrEqual(28);
    expect(r.height).toBeLessThanOrEqual(816);
  });
  it('keeps the size when it fits', () => {
    const r = fitTextLayer(layer(), 960, 816, measure);
    expect(r.size).toBe(64);
    expect(r.lines).toEqual(['hello']);
    expect(r.height).toBeCloseTo(1.2 * 64);
  });
});

describe('barTextHeight', () => {
  it('is 0 with only empty bar layers', () => {
    expect(barTextHeight(project([layer({ content: '  ' })]), measure)).toBe(0);
  });
  it('stacks layers visible at the same time with a 24 gap, max over time', () => {
    const a = layer({ id: 'a', content: 'one' });
    const b = layer({ id: 'b', content: 'two', start: 2 });
    const c = layer({ id: 'c', content: 'x', area: 'video' });
    const h = 1.2 * 64;
    expect(barTextHeight(project([a, b, c]), measure)).toBeCloseTo(2 * h + 24);
    const a2 = layer({ id: 'a', content: 'one', end: 1 });
    expect(barTextHeight(project([a2, b]), measure)).toBeCloseTo(h);
  });
});

type Call = string;
function fakeCtx() {
  const calls: Call[] = [];
  const alphaAtDraw: number[] = [];
  const ctx: Record<string, unknown> = { globalAlpha: 1 };
  for (const n of ['clearRect', 'save', 'restore', 'strokeText', 'fillText']) {
    ctx[n] = (...a: unknown[]) => {
      calls.push(n);
      if (n === 'fillText') alphaAtDraw.push(ctx.globalAlpha as number);
      void a;
    };
  }
  ctx.measureText = (s: string) => ({ width: s.length });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, alphaAtDraw };
}

describe('renderOverlay', () => {
  const layout = layoutFrame('whiteBar', 100);
  const wm = { enabled: true, text: 'chan', position: 'bottom-left' as const, opacity: 0.5 };

  it('clears first and draws nothing for empty layers', () => {
    const { ctx, calls } = fakeCtx();
    renderOverlay(ctx, layout, [layer({ content: ' ' })], null, measure);
    expect(calls[0]).toBe('clearRect');
    expect(calls).not.toContain('fillText');
    expect(calls).not.toContain('strokeText');
  });
  it('strokes before filling', () => {
    const { ctx, calls } = fakeCtx();
    const l = layer({ style: { ...DEFAULT_TEXT_STYLE.none } });
    renderOverlay(ctx, layout, [l], null, measure);
    expect(calls.indexOf('strokeText')).toBeGreaterThan(-1);
    expect(calls.indexOf('strokeText')).toBeLessThan(calls.indexOf('fillText'));
  });
  it('draws the watermark with its opacity and restores alpha', () => {
    const { ctx, calls, alphaAtDraw } = fakeCtx();
    renderOverlay(ctx, layout, [], wm, measure);
    expect(calls.filter((c) => c.endsWith('Text'))).toEqual(['strokeText', 'fillText']); // dark outline under the fill
    expect(alphaAtDraw).toEqual([0.5]);
    expect((ctx as unknown as { globalAlpha: number }).globalAlpha).toBe(1);
  });
  it('skips a disabled watermark', () => {
    const { ctx, calls } = fakeCtx();
    renderOverlay(ctx, layout, [], { ...wm, enabled: false }, measure);
    expect(calls).not.toContain('fillText');
  });
});
