// @vitest-environment node
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaMeta, Project } from '../../src/model/types';
import { DEFAULT_SETTINGS } from '../../src/model/defaults';
import { appendMedia, createProject, duplicateProject } from '../../src/model/ops';

type Db = typeof import('../../src/media/db');
let db: Db;

function meta(id: string): MediaMeta {
  return { id, kind: 'video', name: `${id}.mp4`, mime: 'video/mp4', duration: 5, width: 1080, height: 1920, hasAudio: true, codec: 'avc1' };
}

function projectWith(mediaIds: string[], now: number): Project {
  return appendMedia(createProject('whiteBar', DEFAULT_SETTINGS, now), mediaIds.map(meta));
}

beforeEach(async () => {
  globalThis.indexedDB = new IDBFactory();
  vi.resetModules();
  db = await import('../../src/media/db');
});

describe('putMediaWithThumb', () => {
  it('stores the media record and its thumbnail together', async () => {
    const blob = new Blob(['video'], { type: 'video/mp4' });
    const thumb = new Blob(['jpeg'], { type: 'image/jpeg' });
    await db.putMediaWithThumb(meta('m1'), blob, thumb);
    expect(await db.getMediaMeta('m1')).toEqual(meta('m1'));
    expect((await db.getMediaBlob('m1'))?.size).toBe(blob.size);
    expect((await db.getThumb('m1'))?.size).toBe(thumb.size);
  });
});

describe('projects', () => {
  it('saves and loads the same project', async () => {
    const p = projectWith(['m1'], 1000);
    await db.saveProject(p);
    expect(await db.getProject(p.id)).toEqual(p);
  });

  it('returns undefined for an unknown project', async () => {
    expect(await db.getProject('nope')).toBeUndefined();
  });

  it('lists summaries newest first, with the first clip media as thumbnail', async () => {
    const old = { ...projectWith(['a', 'b'], 1000), updatedAt: 1000 };
    const mid = { ...projectWith([], 2000), updatedAt: 2000 };
    const recent = { ...projectWith(['c'], 3000), updatedAt: 3000 };
    await db.saveProject(old);
    await db.saveProject(recent);
    await db.saveProject(mid);
    const list = await db.listProjects();
    expect(list.map((s) => s.id)).toEqual([recent.id, mid.id, old.id]);
    expect(list.map((s) => s.thumbMediaId)).toEqual(['c', null, 'a']);
    expect(list[0]).toEqual({ id: recent.id, name: recent.name, updatedAt: 3000, thumbMediaId: 'c' });
  });
});

describe('deleteProject', () => {
  it('keeps media still used by a duplicate and removes it after the last user is deleted', async () => {
    const p = projectWith(['m1', 'm2'], 1000);
    const copy = duplicateProject(p, 2000);
    await db.saveProject(p);
    await db.saveProject(copy);
    for (const id of ['m1', 'm2']) {
      await db.putMedia(meta(id), new Blob([id], { type: 'video/mp4' }));
      await db.putThumb(id, new Blob([`t${id}`], { type: 'image/jpeg' }));
    }

    await db.deleteProject(p.id);
    expect(await db.getProject(p.id)).toBeUndefined();
    expect(await db.getMediaMeta('m1')).toEqual(meta('m1'));
    expect(await db.getMediaBlob('m2')).toBeDefined();
    expect(await db.getThumb('m1')).toBeDefined();

    await db.deleteProject(copy.id);
    for (const id of ['m1', 'm2']) {
      expect(await db.getMediaMeta(id)).toBeUndefined();
      expect(await db.getMediaBlob(id)).toBeUndefined();
      expect(await db.getThumb(id)).toBeUndefined();
    }
  });

  it('resolves for an unknown id', async () => {
    await expect(db.deleteProject('nope')).resolves.toBeUndefined();
  });
});

describe('media and thumbs', () => {
  it('round-trips meta and blob', async () => {
    await db.putMedia(meta('m1'), new Blob(['hello'], { type: 'video/mp4' }));
    const blob = await db.getMediaBlob('m1');
    expect(blob?.size).toBe(5);
    expect(blob?.type).toBe('video/mp4');
    expect(await blob?.text()).toBe('hello');
    expect(await db.getMediaMeta('m1')).toEqual(meta('m1'));
  });

  it('round-trips a thumbnail', async () => {
    await db.putThumb('m1', new Blob(['xy'], { type: 'image/jpeg' }));
    const t = await db.getThumb('m1');
    expect(t?.size).toBe(2);
    expect(await db.getThumb('other')).toBeUndefined();
  });
});

describe('settings', () => {
  it('returns DEFAULT_SETTINGS (as a copy) when nothing is saved', async () => {
    const s = await db.getSettings();
    expect(s).toEqual(DEFAULT_SETTINGS);
    expect(s).not.toBe(DEFAULT_SETTINGS);
  });

  it('saves and loads settings', async () => {
    const s = { ...DEFAULT_SETTINGS, watermark: { ...DEFAULT_SETTINGS.watermark, text: '@me' } };
    await db.saveSettings(s);
    expect(await db.getSettings()).toEqual(s);
  });
});

describe('storage full', () => {
  it('translates QuotaExceededError from put into StorageFullError', async () => {
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      await expect(db.putMedia(meta('m1'), new Blob(['x']))).rejects.toBeInstanceOf(db.StorageFullError);
    } finally {
      spy.mockRestore();
    }
  });
});
