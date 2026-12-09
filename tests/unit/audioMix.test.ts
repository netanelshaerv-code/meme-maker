import { describe, it, expect } from 'vitest';
import { planAudio } from '../../src/media/audioMix';
import { DEFAULT_SETTINGS } from '../../src/model/defaults';
import { addAudio, appendMedia, createProject, updateAudio, updateClip } from '../../src/model/ops';
import type { MediaMeta } from '../../src/model/types';

function video(id: string, duration: number, hasAudio: boolean): MediaMeta {
  return { id, kind: 'video', name: id, mime: 'video/mp4', duration, width: 1280, height: 720, hasAudio, codec: 'avc' };
}

function byId(...metas: MediaMeta[]): Map<string, MediaMeta> {
  return new Map(metas.map((m) => [m.id, m]));
}

const empty = () => createProject('whiteBar', DEFAULT_SETTINGS, 0);

describe('planAudio', () => {
  it('skips a muted clip, a clip without sound and a clip at volume 0', () => {
    const muted = video('muted', 2, true);
    const silent = video('silent', 2, true);
    const noSound = video('noSound', 2, false);
    const loud = video('loud', 3, true);
    let p = appendMedia(empty(), [muted, noSound, silent, loud]);
    p = updateClip(p, p.clips[0].id, { muted: true });
    p = updateClip(p, p.clips[2].id, { volume: 0 });
    p = updateClip(p, p.clips[3].id, { volume: 1.5 });

    expect(planAudio(p, byId(muted, silent, noSound, loud))).toEqual([
      { mediaId: 'loud', sourceStart: 0, sourceEnd: 3, at: 6, rate: 1, gain: 1.5 },
    ]);
  });

  it('cuts an audio item that runs past the end of the video', () => {
    const clip = video('clip', 3, false);
    const song = video('song', 10, true);
    let p = appendMedia(empty(), [clip]);
    p = addAudio(p, song, 1);
    p = addAudio(p, song, 0.5);
    p = updateAudio(p, p.audio[1].id, { in: 4, volume: 0.5 });

    expect(planAudio(p, byId(clip, song))).toEqual([
      { mediaId: 'song', sourceStart: 0, sourceEnd: 2, at: 1, rate: 1, gain: 1 },
      { mediaId: 'song', sourceStart: 4, sourceEnd: 6.5, at: 0.5, rate: 1, gain: 0.5 },
    ]);
  });

  it('plays a clip at speed 2 with rate 2', () => {
    const fast = video('fast', 3, true);
    const next = video('next', 1, true);
    let p = appendMedia(empty(), [fast, next]);
    p = updateClip(p, p.clips[0].id, { speed: 2 });

    expect(planAudio(p, byId(fast, next))).toEqual([
      { mediaId: 'fast', sourceStart: 0, sourceEnd: 3, at: 0, rate: 2, gain: 1 },
      { mediaId: 'next', sourceStart: 0, sourceEnd: 1, at: 1.5, rate: 1, gain: 1 },
    ]);
  });
});
