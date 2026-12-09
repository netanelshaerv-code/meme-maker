import { test, expect, type Page } from '@playwright/test';
import { FIX, getFixture } from './helpers/fixtures';

interface FileData {
  fname: string;
  mimeType: string;
  b64: string;
}

interface Probed {
  type: string;
  duration: number;
  width: number;
  height: number;
  videoCodec: string;
  audioCodec: string | null;
}

async function fixtureFiles(page: Page, names: Array<keyof typeof FIX>): Promise<FileData[]> {
  const out: FileData[] = [];
  for (const name of names) {
    const fx = await getFixture(page, name, FIX[name]);
    out.push({ fname: fx.name, mimeType: fx.mimeType, b64: fx.buffer.toString('base64') });
  }
  return out;
}

/**
 * Imports the files in the page and stores a whiteBar project on window.__project. With `full`, the
 * project is the meme of the brief: whiteFlash between the first two clips, a bar text and a channel name.
 */
async function buildProject(page: Page, files: FileData[], full: boolean): Promise<void> {
  await page.evaluate(
    async ({ files, full }) => {
      const mm = window.__mm as any;
      const asFiles = files.map(
        (f) => new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.fname, { type: f.mimeType }),
      );
      const metas = await mm.importFiles(asFiles);
      const settings = {
        watermark: { text: full ? '@memes' : '', position: 'bottom-left', opacity: 0.6, enabledByDefault: true },
        lastStyle: null,
      };
      let p = mm.appendMedia(mm.createProject('whiteBar', settings, Date.now()), metas);
      if (full) {
        p = mm.updateText(p, p.texts[0].id, { content: 'בדיקה 😭 test' });
        p = mm.setTransition(p, p.clips[0].id, { type: 'whiteFlash', duration: 0.3, intensity: 1 });
      }
      (window as any).__project = p;
    },
    { files, full },
  );
}

/** Exports window.__project and re-opens the MP4 with Mediabunny in the page. */
async function exportAndProbe(page: Page): Promise<Probed> {
  return page.evaluate(async () => {
    const mm = window.__mm as any;
    const blob: Blob = await mm.exportProject((window as any).__project, () => {});
    const { Input, BlobSource, ALL_FORMATS } = mm.mediabunny;
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      const audio = await input.getPrimaryAudioTrack();
      return {
        type: blob.type,
        duration: await input.computeDuration(),
        width: await video.getDisplayWidth(),
        height: await video.getDisplayHeight(),
        videoCodec: video.codec,
        audioCodec: audio ? audio.codec : null,
      };
    } finally {
      input.dispose();
    }
  });
}

test.beforeEach(async ({ page }) => {
  // R6: no system share sheet in Edge; saveVideo must take the download path.
  await page.addInitScript(() => {
    delete (Navigator.prototype as any).share;
    delete (Navigator.prototype as any).canShare;
  });
  await page.goto('/');
  // mediabunny is registered a moment later (dynamic import, DEV only).
  await page.waitForFunction(() => !!(window.__mm as any)?.importFiles && !!(window.__mm as any)?.mediabunny);
});

test('export produces valid mp4', async ({ page }) => {
  await buildProject(page, await fixtureFiles(page, ['red', 'green']), true);
  const info = await exportAndProbe(page);
  expect(info.type).toBe('video/mp4');
  expect(Math.abs(info.duration - 5)).toBeLessThanOrEqual(1 / 30);
  expect(info).toMatchObject({ width: 1080, height: 1920, videoCodec: 'avc', audioCodec: 'aac' });
});

test('first frame layout', async ({ page }) => {
  await buildProject(page, await fixtureFiles(page, ['red', 'green']), true);
  const px = await page.evaluate(async () => {
    const mm = window.__mm as any;
    const blob: Blob = await mm.exportProject((window as any).__project, () => {});
    const { Input, BlobSource, ALL_FORMATS, CanvasSink } = mm.mediabunny;
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const sink = new CanvasSink(await input.getPrimaryVideoTrack());
      const { canvas } = await sink.getCanvas(0);
      const ctx = (canvas as HTMLCanvasElement).getContext('2d')!;
      const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
      const isRed = (x: number, y: number) => {
        const [r, g] = at(x, y);
        return r > 200 && g < 60;
      };
      let top = -1;
      let bottom = -1;
      for (let y = 0; y < 1920; y++) {
        if (!isRed(540, y)) continue;
        if (top < 0) top = y;
        bottom = y;
      }
      return { bar: at(540, 40), mid: at(540, 1100), left: isRed(2, 1100), right: isRed(1077, 1100), top, bottom };
    } finally {
      input.dispose();
    }
  });
  expect(px.bar.slice(0, 3).every((v) => v >= 245)).toBe(true);
  expect(px.mid[0]).toBeGreaterThan(200);
  expect(px.mid[1]).toBeLessThan(60);
  expect(px.left && px.right).toBe(true); // red fills the width
  expect(Math.abs(px.top - 816)).toBeLessThanOrEqual(4);
  expect(Math.abs(px.bottom - 1423)).toBeLessThanOrEqual(4);
});

test('colr full-range flag matches the encoded luma', async ({ page }) => {
  await buildProject(page, await fixtureFiles(page, ['red', 'green']), true);
  const r = await page.evaluate(async () => {
    const mm = window.__mm as any;
    const range = await mm.detectEncoderRange();
    const rgb = await mm.detectEncoderRange({ forceRgb: true }); // test-only: the canvas read path
    const detected: boolean = await mm.detectEncoderFullRange();
    const blob: Blob = await mm.exportProject((window as any).__project, () => {});

    // Flags byte of every 19-byte nclx colr box.
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const flags: number[] = [];
    for (let i = 0; i + 19 <= bytes.length; i++) {
      if (view.getUint32(i) === 19 && String.fromCharCode(...bytes.subarray(i + 4, i + 12)) === 'colrnclx') {
        flags.push(bytes[i + 18]);
      }
    }

    // Raw luma of the white bar, straight from the decoder (no colour conversion).
    const { Input, BlobSource, ALL_FORMATS, EncodedPacketSink } = mm.mediabunny;
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      const config = await track.getDecoderConfig();
      const packet = await new EncodedPacketSink(track).getFirstPacket();
      const frame = await new Promise<VideoFrame>((resolve, reject) => {
        const decoder = new VideoDecoder({ output: resolve, error: reject });
        decoder.configure(config);
        decoder.decode(packet.toEncodedVideoChunk());
        decoder.flush().then(() => decoder.close(), reject);
      });
      const data = new Uint8Array(frame.allocationSize());
      const [luma] = await frame.copyTo(data);
      const y = data[luma.offset + 60 * luma.stride + 540];
      const result = { range, rgb, detected, flags, format: frame.format, y };
      frame.close();
      return result;
    } finally {
      input.dispose();
    }
  });
  // Edge encodes canvas frames to full-range YUV, and both read paths must see it.
  expect(r.range).toMatchObject({ fullRange: true, via: expect.stringMatching(/^(yuv|rgb)$/) });
  expect(r.range.sample).toBeGreaterThanOrEqual(245);
  expect(r.rgb).toMatchObject({ fullRange: true, via: 'rgb' });
  expect(r.rgb.sample).toBeGreaterThanOrEqual(245);
  expect(r.detected).toBe(true);
  expect(r.format).toMatch(/^(I4|NV12)/); // plane 0 is luma
  expect(r.flags).toHaveLength(1);
  expect((r.flags[0] & 0x80) !== 0).toBe(r.y >= 245); // flag set <=> white is coded as 255, not 235
});

test('export without audio', async ({ page }) => {
  await buildProject(page, await fixtureFiles(page, ['yellowImg']), false);
  const info = await exportAndProbe(page);
  expect(info.audioCodec).toBeNull();
  expect(Math.abs(info.duration - 3)).toBeLessThanOrEqual(1 / 30);
  expect(info).toMatchObject({ width: 1080, height: 1920, videoCodec: 'avc' });
});

test('abort', async ({ page }) => {
  await buildProject(page, await fixtureFiles(page, ['red', 'green']), true);
  const result = await page.evaluate(async () => {
    const mm = window.__mm as any;
    const controller = new AbortController();
    let last = 0;
    try {
      await mm.exportProject(
        (window as any).__project,
        (f: number) => {
          last = f;
          if (f > 0.2) controller.abort();
        },
        controller.signal,
      );
      return { name: 'resolved', last };
    } catch (e) {
      return { name: (e as Error).name, last };
    }
  });
  expect(result.name).toBe('AbortError');
  expect(result.last).toBeGreaterThan(0.2);
  expect(result.last).toBeLessThan(0.3); // stopped at the next frame, not at the end
});

test('saveVideo downloads when Web Share is unavailable', async ({ page }) => {
  const download = page.waitForEvent('download');
  const result = await page.evaluate(() =>
    (window.__mm as any).saveVideo(new Blob([new Uint8Array([0, 0, 0, 8])], { type: 'video/mp4' }), 'meme.mp4'),
  );
  expect(result).toBe('downloaded');
  expect((await download).suggestedFilename()).toBe('meme.mp4');
});

test('device check page shows the encoder colour range after the export', async ({ page }) => {
  await page.goto('/?mmdebug&device');
  await page.getByRole('button', { name: 'הרץ בדיקה' }).click();
  await expect(page.getByText('זמן ייצוא:')).toBeVisible({ timeout: 60_000 });
  // Edge writes full-range white, read as 255 on either path.
  await expect(page.getByText('טווח צבע של המקודד:')).toHaveText(/^טווח צבע של המקודד: מלא \(\d+, (yuv|rgb)\)$/);
});
