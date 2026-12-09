import { test, expect, type Page } from '@playwright/test';
import { FIX, getFixture, type FixtureSpec } from './helpers/fixtures';

interface Imported {
  id: string;
  kind: 'video' | 'image';
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

/** Generates (or loads cached) fixture bytes, rebuilds a File in the page and imports it. */
async function importFixture(page: Page, name: string, spec: FixtureSpec): Promise<Imported> {
  const fx = await getFixture(page, name, spec);
  return page.evaluate(
    async ({ fname, mimeType, b64 }) => {
      const mm = window.__mm as any;
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const file = new File([bytes], fname, { type: mimeType });
      const [meta] = await mm.importFiles([file]);
      return meta;
    },
    { fname: fx.name, mimeType: fx.mimeType, b64: fx.buffer.toString('base64') },
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.__mm as any)?.importFiles);
});

test('imports video with audio', async ({ page }) => {
  const meta = await importFixture(page, 'red', FIX.red);
  expect(meta).toMatchObject({ kind: 'video', width: 1280, height: 720, hasAudio: true });
  // The video track's length (90 frames), not the container's: the AAC tail ends 8 ms later.
  expect(Math.abs(meta.duration - 3)).toBeLessThanOrEqual(0.001);
});

test('downscales 4K', async ({ page }) => {
  const meta = await importFixture(page, 'blue4k', FIX.blue4k);
  expect(meta).toMatchObject({ width: 1920, height: 1080 });
  const stored = await page.evaluate(async (id) => {
    const mm = window.__mm as any;
    const blob: Blob = await mm.getMediaBlob(id);
    const probed = await mm.probeFile(new File([blob], 'stored', { type: blob.type }));
    return { width: probed.width, height: probed.height };
  }, meta.id);
  expect(stored).toEqual({ width: 1920, height: 1080 });
});

test('rotation gives display dims', async ({ page }) => {
  const meta = await importFixture(page, 'rotated', FIX.rotated);
  expect(meta).toMatchObject({ width: 720, height: 1280 });
});

test('rotated 4K portrait is downscaled to 1080x1920', async ({ page }) => {
  const spec: FixtureSpec = { kind: 'video', width: 3840, height: 2160, seconds: 1, color: '#00ffff', rotation: 90 };
  const meta = await importFixture(page, 'rotated4k', spec);
  expect(meta).toMatchObject({ width: 1080, height: 1920 });
  const stored = await page.evaluate(async (id) => {
    const mm = window.__mm as any;
    const blob: Blob = await mm.getMediaBlob(id);
    const probed = await mm.probeFile(new File([blob], 'stored', { type: blob.type }));
    return { width: probed.width, height: probed.height };
  }, meta.id);
  expect(stored).toEqual({ width: 1080, height: 1920 });
});

test('imports image', async ({ page }) => {
  const meta = await importFixture(page, 'yellowImg', FIX.yellowImg);
  expect(meta).toMatchObject({ kind: 'image', duration: 0, width: 800 });
});

test('thumbnail exists', async ({ page }) => {
  const meta = await importFixture(page, 'green', FIX.green);
  const thumb = await page.evaluate(async (id) => {
    const t: Blob | undefined = await (window.__mm as any).getThumb(id);
    return t ? { isBlob: t instanceof Blob, type: t.type, size: t.size } : null;
  }, meta.id);
  expect(thumb).not.toBeNull();
  expect(thumb!.isBlob).toBe(true);
  expect(thumb!.type).toBe('image/jpeg');
  expect(thumb!.size).toBeGreaterThan(0);
});
