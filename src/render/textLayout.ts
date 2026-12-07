import type { Project, TextLayer } from '../model/types';
import { FONTS, fontStack } from './fonts';

export type Measure = (text: string, font: string) => number;

export const TEXT_MAX_WIDTH = 960; // 1080 - 2*60
export const BAR_TEXT_MAX_HEIGHT = 816; // 960 - 144
export const VIDEO_TEXT_MAX_HEIGHT = 768;
export const STACK_GAP = 24;
const MIN_SIZE = 28;
const LINE_HEIGHT = 1.2;

const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LETTER = /\p{L}/u;

export function detectDirection(text: string): 'rtl' | 'ltr' {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LETTER.test(ch)) return 'ltr';
  }
  return 'rtl';
}

function graphemes(s: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment);
}

function breakWord(word: string, maxWidth: number, font: string, measure: Measure): string[] {
  const out: string[] = [];
  let cur = '';
  for (const g of graphemes(word)) {
    if (cur !== '' && measure(cur + g, font) > maxWidth) {
      out.push(cur);
      cur = g;
    } else {
      cur += g;
    }
  }
  if (cur !== '') out.push(cur);
  return out;
}

export function wrapText(text: string, maxWidth: number, font: string, measure: Measure): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let cur = '';
    for (const word of paragraph.split(' ')) {
      if (word === '') continue;
      const candidate = cur === '' ? word : `${cur} ${word}`;
      if (measure(candidate, font) <= maxWidth) {
        cur = candidate;
        continue;
      }
      if (cur !== '') lines.push(cur);
      if (measure(word, font) <= maxWidth) {
        cur = word;
      } else {
        const parts = breakWord(word, maxWidth, font, measure);
        cur = parts.pop() ?? '';
        lines.push(...parts);
      }
    }
    lines.push(cur);
  }
  return lines;
}

export function layerFont(layer: TextLayer, size: number): string {
  const f = layer.style.font;
  return `${FONTS[f].weight} ${size}px ${fontStack(f)}`;
}

export function fitTextLayer(
  layer: TextLayer,
  maxWidth: number,
  maxHeight: number,
  measure: Measure,
): { lines: string[]; size: number; height: number } {
  let size = layer.style.size;
  let lines = wrapText(layer.content, maxWidth, layerFont(layer, size), measure);
  let height = lines.length * LINE_HEIGHT * size;
  while (height > maxHeight && size > MIN_SIZE) {
    size = Math.max(MIN_SIZE, size - 4);
    lines = wrapText(layer.content, maxWidth, layerFont(layer, size), measure);
    height = lines.length * LINE_HEIGHT * size;
  }
  return { lines, size, height };
}

export function isBlank(layer: TextLayer): boolean {
  return layer.content.trim() === '';
}

export function fitLayer(layer: TextLayer, measure: Measure) {
  return fitTextLayer(
    layer,
    TEXT_MAX_WIDTH,
    layer.area === 'bar' ? BAR_TEXT_MAX_HEIGHT : VIDEO_TEXT_MAX_HEIGHT,
    measure,
  );
}

/** Tallest stack of simultaneously visible bar texts over the whole project, so the bar never changes height. */
export function barTextHeight(p: Project, measure: Measure): number {
  const bar = p.texts.filter((t) => t.area === 'bar' && !isBlank(t));
  let max = 0;
  for (const { start: s } of bar) {
    const visible = bar.filter((t) => t.start <= s && s < (t.end ?? Infinity));
    const total =
      visible.reduce((sum, t) => sum + fitLayer(t, measure).height, 0) + STACK_GAP * (visible.length - 1);
    if (total > max) max = total;
  }
  return max;
}
