import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

export interface FixtureSpec {
  kind: 'video' | 'image';
  width: number;
  height: number;
  seconds?: number;
  color: string;
  toneHz?: number;
  rotation?: 0 | 90;
}

export const FIX = {
  red: { kind: 'video', width: 1280, height: 720, seconds: 3, color: '#ff0000', toneHz: 440 },
  green: { kind: 'video', width: 720, height: 1280, seconds: 2, color: '#00ff00', toneHz: 660 },
  blue4k: { kind: 'video', width: 3840, height: 2160, seconds: 1, color: '#0000ff' },
  rotated: { kind: 'video', width: 1280, height: 720, seconds: 1, color: '#ff00ff', rotation: 90 },
  yellowImg: { kind: 'image', width: 800, height: 800, color: '#ffff00' },
} as const satisfies Record<string, FixtureSpec>;

const FIXTURE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '.fixtures');

const EXT_BY_MIME: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'image/jpeg': 'jpg',
};
const MIME_BY_EXT: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', jpg: 'image/jpeg' };

/**
 * Returns the fixture file, generating it in the page with window.__mm.makeFixture the first time
 * and caching the bytes in e2e/.fixtures/<name>.<ext>. The page must already have loaded the app.
 */
export async function getFixture(
  page: Page,
  name: string,
  spec: FixtureSpec,
): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  for (const ext of Object.keys(MIME_BY_EXT)) {
    const path = join(FIXTURE_DIR, `${name}.${ext}`);
    if (existsSync(path)) {
      return { name: `${name}.${ext}`, mimeType: MIME_BY_EXT[ext], buffer: readFileSync(path) };
    }
  }

  const made = await page.evaluate(async (s) => {
    const blob: Blob = await (window.__mm as any).makeFixture(s);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { mime: blob.type, b64: btoa(bin) };
  }, spec);

  const ext = EXT_BY_MIME[made.mime];
  if (!ext) throw new Error(`makeFixture returned unexpected type "${made.mime}"`);
  const buffer = Buffer.from(made.b64, 'base64');
  mkdirSync(FIXTURE_DIR, { recursive: true });
  writeFileSync(join(FIXTURE_DIR, `${name}.${ext}`), buffer);
  return { name: `${name}.${ext}`, mimeType: made.mime, buffer };
}
