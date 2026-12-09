import { test, expect, type Page } from '@playwright/test';

type Px = [number, number, number, number];

interface Scenario {
  template: 'whiteBar' | 'blackBar';
  fx?: Record<string, number>;
  overlay?: boolean;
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
    const comp = new mm.Compositor(canvas, { preserveDrawingBuffer: true });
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
