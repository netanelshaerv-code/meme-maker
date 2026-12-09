import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { DEFAULT_SETTINGS } from '../model/defaults';
import { mediaIdsOf } from '../model/ops';
import type { MediaMeta, Project, Settings } from '../model/types';

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  thumbMediaId: string | null;
}

export class StorageFullError extends Error {
  constructor(message = 'Storage is full') {
    super(message);
    this.name = 'StorageFullError';
  }
}

interface MemeMakerDB extends DBSchema {
  projects: { key: string; value: Project };
  media: { key: string; value: { meta: MediaMeta; blob: Blob } };
  thumbs: { key: string; value: Blob };
  settings: { key: 'settings'; value: Settings };
}

let dbPromise: Promise<IDBPDatabase<MemeMakerDB>> | undefined;

function getDb(): Promise<IDBPDatabase<MemeMakerDB>> {
  dbPromise ??= openDB<MemeMakerDB>('mememaker', 1, {
    upgrade(db) {
      db.createObjectStore('projects', { keyPath: 'id' });
      db.createObjectStore('media');
      db.createObjectStore('thumbs');
      db.createObjectStore('settings');
    },
  });
  return dbPromise;
}

function isQuotaError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'QuotaExceededError';
}

/** Runs a write and turns a QuotaExceededError (sync throw, request error or abort) into StorageFullError. */
async function guardWrite(write: () => Promise<unknown>): Promise<void> {
  try {
    await write();
  } catch (e) {
    if (isQuotaError(e)) throw new StorageFullError();
    throw e;
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const db = await getDb();
  const all = await db.getAll('projects');
  return all
    .map((p) => ({
      id: p.id,
      name: p.name,
      updatedAt: p.updatedAt,
      thumbMediaId: p.clips[0]?.mediaId ?? null,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | undefined> {
  return (await getDb()).get('projects', id);
}

export function saveProject(p: Project): Promise<void> {
  return guardWrite(async () => (await getDb()).put('projects', p));
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['projects', 'media', 'thumbs'], 'readwrite');
  const doomed = await tx.objectStore('projects').get(id);
  if (!doomed) {
    await tx.done;
    return;
  }
  await tx.objectStore('projects').delete(id);
  const stillUsed = new Set<string>();
  for (const p of await tx.objectStore('projects').getAll()) {
    for (const mediaId of mediaIdsOf(p)) stillUsed.add(mediaId);
  }
  for (const mediaId of mediaIdsOf(doomed)) {
    if (stillUsed.has(mediaId)) continue;
    await tx.objectStore('media').delete(mediaId);
    await tx.objectStore('thumbs').delete(mediaId);
  }
  await tx.done;
}

export function putMedia(meta: MediaMeta, blob: Blob): Promise<void> {
  return guardWrite(async () => (await getDb()).put('media', { meta, blob }, meta.id));
}

/** Writes the media record and its thumbnail in one transaction: both are stored or neither. */
export function putMediaWithThumb(meta: MediaMeta, blob: Blob, thumb: Blob): Promise<void> {
  return guardWrite(async () => {
    const tx = (await getDb()).transaction(['media', 'thumbs'], 'readwrite');
    await Promise.all([
      tx.objectStore('media').put({ meta, blob }, meta.id),
      tx.objectStore('thumbs').put(thumb, meta.id),
      tx.done,
    ]);
  });
}

export async function getMediaMeta(id: string): Promise<MediaMeta | undefined> {
  return (await (await getDb()).get('media', id))?.meta;
}

export async function getMediaBlob(id: string): Promise<Blob | undefined> {
  return (await (await getDb()).get('media', id))?.blob;
}

export function putThumb(mediaId: string, blob: Blob): Promise<void> {
  return guardWrite(async () => (await getDb()).put('thumbs', blob, mediaId));
}

export async function getThumb(mediaId: string): Promise<Blob | undefined> {
  return (await getDb()).get('thumbs', mediaId);
}

export async function getSettings(): Promise<Settings> {
  const saved = await (await getDb()).get('settings', 'settings');
  return saved ?? structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(s: Settings): Promise<void> {
  return guardWrite(async () => (await getDb()).put('settings', s, 'settings'));
}
