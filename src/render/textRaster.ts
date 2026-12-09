import type { TextLayer, Watermark } from '../model/types';
import { CANVAS } from '../model/types';
import type { FrameLayout } from './layout';
import { FONTS, fontStack } from './fonts';
import { STACK_GAP, TEXT_MAX_WIDTH, detectDirection, fitLayer, isBlank, layerFont, type Measure } from './textLayout';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const LINE_HEIGHT = 1.2;
const WATERMARK_SIZE = 44;
const WATERMARK_INSET = 40;
const WATERMARK_OUTLINE = 6;

type Fitted = { layer: TextLayer; lines: string[]; size: number; height: number };

function drawBlock(ctx: Ctx, f: Fitted, anchorX: number, top: number): void {
  const { layer, lines, size } = f;
  const { style } = layer;
  ctx.save();
  ctx.font = layerFont(layer, size);
  ctx.direction = detectDirection(layer.content);
  ctx.textBaseline = 'middle';
  let x = anchorX;
  if (style.align === 'left') {
    ctx.textAlign = 'left';
    x = anchorX - TEXT_MAX_WIDTH / 2;
  } else if (style.align === 'right') {
    ctx.textAlign = 'right';
    x = anchorX + TEXT_MAX_WIDTH / 2;
  } else {
    ctx.textAlign = 'center';
  }
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const y = top + (i + 0.5) * LINE_HEIGHT * size;
    if (style.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
    }
    if (style.stroke) {
      ctx.lineWidth = style.stroke.width;
      ctx.strokeStyle = style.stroke.color;
      ctx.strokeText(line, x, y);
    } else if (style.shadow) {
      ctx.fillStyle = style.color;
      ctx.fillText(line, x, y);
    }
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = style.color;
    ctx.fillText(line, x, y);
  });
  ctx.restore();
}

function drawWatermark(ctx: Ctx, layout: FrameLayout, wm: Watermark): void {
  const v = layout.video;
  const left = wm.position.endsWith('left');
  const top = wm.position.startsWith('top');
  const x = left ? v.x + WATERMARK_INSET : v.x + v.w - WATERMARK_INSET;
  const y = top ? v.y + WATERMARK_INSET : v.y + v.h - WATERMARK_INSET;
  ctx.save();
  ctx.font = `${FONTS.poppins.weight} ${WATERMARK_SIZE}px ${fontStack('poppins')}`;
  ctx.globalAlpha = wm.opacity;
  ctx.textAlign = left ? 'left' : 'right';
  ctx.textBaseline = top ? 'top' : 'bottom';
  // A dark outline under the white fill keeps the name readable on light video and on a white background.
  ctx.lineJoin = 'round';
  ctx.lineWidth = WATERMARK_OUTLINE;
  ctx.strokeStyle = '#000000';
  ctx.strokeText(wm.text, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(wm.text, x, y);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Draws only texts and watermark on a transparent canvas; the compositor fills the bar color itself. */
export function renderOverlay(
  ctx: Ctx,
  layout: FrameLayout,
  texts: TextLayer[],
  watermark: Watermark | null,
  measure: Measure,
): void {
  ctx.clearRect(0, 0, CANVAS.width, CANVAS.height);

  const fitted = texts.filter((t) => !isBlank(t)).map((layer) => ({ layer, ...fitLayer(layer, measure) }));

  const barItems = fitted.filter((f) => f.layer.area === 'bar');
  if (barItems.length > 0) {
    const box = layout.bar ?? layout.video;
    const total = barItems.reduce((s, f) => s + f.height, 0) + STACK_GAP * (barItems.length - 1);
    let top = box.y + (box.h - total) / 2;
    for (const f of barItems) {
      drawBlock(ctx, f, CANVAS.width / 2, top);
      top += f.height + STACK_GAP;
    }
  }

  for (const f of fitted) {
    if (f.layer.area === 'video') drawBlock(ctx, f, f.layer.x, f.layer.y - f.height / 2);
  }

  if (watermark && watermark.enabled && watermark.text !== '') drawWatermark(ctx, layout, watermark);
}
