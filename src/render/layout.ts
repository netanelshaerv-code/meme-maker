import { CANVAS, type ClipTransform, type TemplateId } from '../model/types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameLayout {
  bar: Rect | null;
  barColor: string | null;
  video: Rect;
  bgColor: string;
}

const BAR_PADDING = 144;
const BAR_MIN = 320;
const BAR_MAX = 960;

export function layoutFrame(template: TemplateId, barTextHeight: number): FrameLayout {
  if (template === 'none') {
    return {
      bar: null,
      barColor: null,
      video: { x: 0, y: 0, w: CANVAS.width, h: CANVAS.height },
      bgColor: '#000000',
    };
  }
  const barH = Math.min(BAR_MAX, Math.max(BAR_MIN, barTextHeight + BAR_PADDING));
  const color = template === 'whiteBar' ? '#ffffff' : '#000000';
  return {
    bar: { x: 0, y: 0, w: CANVAS.width, h: barH },
    barColor: color,
    video: { x: 0, y: barH, w: CANVAS.width, h: CANVAS.height - barH },
    bgColor: color,
  };
}

/** Where the media is drawn: fills the video width, centered vertically, then scaled around the video center and shifted. */
export function clipDrawRect(mediaW: number, mediaH: number, video: Rect, tr: ClipTransform): Rect {
  const w = video.w;
  const h = (mediaH * w) / mediaW;
  const cx = video.x + video.w / 2 + tr.x;
  const cy = video.y + video.h / 2 + tr.y;
  const sw = w * tr.scale;
  const sh = h * tr.scale;
  return { x: cx - sw / 2, y: cy - sh / 2, w: sw, h: sh };
}
