import { test, expect, type Page } from '@playwright/test';

type Px = [number, number, number, number];

interface Scenario {
  template: 'whiteBar' | 'blackBar';
  fx?: Record<string, number>;
  overlay?: boolean;
  /** Backing scale of the compositor (default 1). */
  scale?: number;
  /** Top half of the source red, bottom half blue (default: all red). */
  twoTone?: boolean;
  points: Array<[number, number]>;
}

/** Draws one frame (red 1280x720 source) and reads the given 1080x1920 pixels. */
async function drawAndRead(page: Page, s: Scenario): Promise<Px[]> {
  return page.evaluate((sc) => {
    const mm = window.__mm as any;
    const layout = mm.layoutFrame(sc.template, 100);
    const source = document.createElement('canvas');
    source.width = 1280;
    source.height = 720;
    const sctx = source.getContext('2d')!;
    sctx.fillStyle = '#ff0000';
    sctx.fillRect(0, 0, 1280, 720);
    if (sc.twoTone) {
      sctx.fillStyle = '#0000ff';
      sctx.fillRect(0, 360, 1280, 360);
    }

    let overlay: HTMLCanvasElement | null = null;
    if (sc.overlay) {
      overlay = document.createElement('canvas');
      overlay.width = 1080;
      overlay.height = 1920;
      const octx = overlay.getContext('2d')!;
      octx.fillStyle = '#000000';
      octx.fillRect(520, 80, 40, 40);
    }

    const canvas = document.createElement('canvas');
    const comp = new mm.Compositor(canvas, { scale: sc.scale, preserveDrawingBuffer: true });
    comp.draw({
      source,
      sourceW: 1280,
      sourceH: 720,
      drawRect: layout.video,
      fx: { ...mm.IDENTITY_FX, ...(sc.fx ?? {}) },
      layout,
      overlay,
    });
    const out = sc.points.map(([x, y]) => comp.readPixel(x, y));
    comp.dispose();
    return out;
  }, s);
}

function expectPx(actual: Px, expected: [number, number, number]): void {
  for (let i = 0; i < 3; i++) expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(2);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.__mm as any)?.Compositor);
});

test('bar is white, video is red', async ({ page }) => {
  const [bar, video] = await drawAndRead(page, { template: 'whiteBar', points: [[540, 100], [540, 960]] });
  expectPx(bar, [255, 255, 255]);
  expectPx(video, [255, 0, 0]);
});

test('flash=1 whitens only video', async ({ page }) => {
  const [bar, video] = await drawAndRead(page, {
    template: 'blackBar',
    fx: { flash: 1 },
    points: [[540, 100], [540, 960]],
  });
  expectPx(bar, [0, 0, 0]);
  expectPx(video, [255, 255, 255]);
});

test('whip end leaves background', async ({ page }) => {
  const [video] = await drawAndRead(page, {
    template: 'blackBar',
    fx: { offsetX: -1080 },
    points: [[540, 960]],
  });
  expectPx(video, [0, 0, 0]);
});

test('overlay draws on top', async ({ page }) => {
  const [px, other] = await drawAndRead(page, {
    template: 'whiteBar',
    overlay: true,
    points: [[540, 100], [300, 100]],
  });
  expectPx(px, [0, 0, 0]);
  expectPx(other, [255, 255, 255]);
});

test('two-tone source is upright: red on top, blue below', async ({ page }) => {
  const [top, bottom] = await drawAndRead(page, {
    template: 'whiteBar',
    twoTone: true,
    points: [[540, 600], [540, 1600]],
  });
  expectPx(top, [255, 0, 0]);
  expectPx(bottom, [0, 0, 255]);
});

test('scale 0.5 backing: size, bar/video boundary and upright clip', async ({ page }) => {
  const size = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const comp = new (window.__mm as any).Compositor(c, { scale: 0.5 });
    const r = [c.width, c.height];
    comp.dispose();
    return r;
  });
  expect(size).toEqual([540, 960]);
  const [barEdge, videoEdge, top, bottom] = await drawAndRead(page, {
    template: 'blackBar',
    twoTone: true,
    scale: 0.5,
    points: [[540, 318], [540, 322], [540, 600], [540, 1600]],
  });
  expectPx(barEdge, [0, 0, 0]);
  expectPx(videoEdge, [255, 0, 0]);
  expectPx(top, [255, 0, 0]);
  expectPx(bottom, [0, 0, 255]);
});

test('rotation 90 turns around the video center; offset moves after', async ({ page }) => {
  // clockwise 90: the red top half goes to the right of the pivot (540,1120), blue to the left.
  const [right, left, outside, bar] = await drawAndRead(page, {
    template: 'whiteBar',
    twoTone: true,
    fx: { rotation: 90 },
    points: [[1000, 1120], [100, 1120], [540, 400], [540, 100]],
  });
  expectPx(right, [255, 0, 0]);
  expectPx(left, [0, 0, 255]);
  expectPx(outside, [255, 255, 255]); // rotated quad is only 1080 tall: background shows
  expectPx(bar, [255, 255, 255]);

  // offset applies after the transform: shifting by +400 in y moves the red/blue boundary to y=1520.
  const [red, blue] = await drawAndRead(page, {
    template: 'whiteBar',
    twoTone: true,
    fx: { offsetY: 400 },
    points: [[540, 1500], [540, 1540]],
  });
  expectPx(red, [255, 0, 0]);
  expectPx(blue, [0, 0, 255]);
});

test('scale 0.5 fx shrinks around the video center', async ({ page }) => {
  const [bg, red, blue] = await drawAndRead(page, {
    template: 'blackBar',
    twoTone: true,
    fx: { scale: 0.5 },
    points: [[540, 500], [540, 900], [540, 1300]],
  });
  expectPx(bg, [0, 0, 0]); // blackBar background shows above the shrunk clip (y < 720)
  expectPx(red, [255, 0, 0]);
  expectPx(blue, [0, 0, 255]);
});

test('overlay is re-uploaded only when its version changes', async ({ page }) => {
  const px = await page.evaluate(() => {
    const mm = window.__mm as any;
    const layout = mm.layoutFrame('whiteBar', 100);
    const source = document.createElement('canvas');
    source.width = 16;
    source.height = 16;
    const overlay = document.createElement('canvas');
    overlay.width = 1080;
    overlay.height = 1920;
    const octx = overlay.getContext('2d')!;
    octx.fillStyle = '#000000';
    octx.fillRect(520, 80, 40, 40); // A: black at (540,100)
    const comp = new mm.Compositor(document.createElement('canvas'), { preserveDrawingBuffer: true });
    const draw = (version: number) =>
      comp.draw({ source, sourceW: 16, sourceH: 16, drawRect: layout.video, fx: { ...mm.IDENTITY_FX }, layout, overlay, overlayVersion: version });
    draw(1);
    const first = comp.readPixel(540, 100);
    octx.clearRect(0, 0, 1080, 1920);
    octx.fillStyle = '#000000';
    octx.fillRect(220, 80, 40, 40); // B: black at (240,100), (540,100) now transparent
    draw(1);
    const stale = [comp.readPixel(540, 100), comp.readPixel(240, 100)];
    draw(2);
    const fresh = [comp.readPixel(540, 100), comp.readPixel(240, 100)];
    comp.dispose();
    return { first, stale, fresh };
  });
  expectPx(px.first, [0, 0, 0]);
  expectPx(px.stale[0], [0, 0, 0]); // old pixel stays
  expectPx(px.stale[1], [255, 255, 255]);
  expectPx(px.fresh[0], [255, 255, 255]);
  expectPx(px.fresh[1], [0, 0, 0]);
});
