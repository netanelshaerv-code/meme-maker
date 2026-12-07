import type {
  AudioItem,
  Clip,
  ClipEffect,
  EffectType,
  MediaMeta,
  Project,
  Settings,
  TemplateId,
  TextLayer,
  TextStyle,
  Transition,
} from './types';
import { DEFAULT_TEXT_STYLE, IMAGE_DEFAULT_DURATION, IMAGE_MAX_DURATION } from './defaults';
import { newId } from './ids';
import { clipDuration, locate } from './timeline';

/** Shortest source range a clip may keep, in seconds. */
const MIN_SOURCE = 0.1;
/** Splitting closer than one frame to a clip edge would leave a sliver. */
const MIN_SPLIT = 1 / 30;

const DEFAULT_EFFECT_DURATION: Record<Exclude<EffectType, 'slowZoom'>, number> = {
  zoomPunch: 1.0,
  shake: 0.5,
  flash: 0.4,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** The last clip has nothing to transition into, so it never keeps a transition. */
function withoutLastTransition(clips: Clip[]): Clip[] {
  const last = clips[clips.length - 1];
  if (!last || last.transitionToNext === null) return clips;
  return [...clips.slice(0, -1), { ...last, transitionToNext: null }];
}

function mapClip(p: Project, clipId: string, fn: (c: Clip) => Clip): Project {
  const i = p.clips.findIndex((c) => c.id === clipId);
  if (i < 0) return p;
  return { ...p, clips: p.clips.map((c, j) => (j === i ? fn(c) : c)) };
}

export function createProject(template: TemplateId, settings: Settings, now: number): Project {
  const d = new Date(now);
  const name = `ממ ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const last = settings.lastStyle;
  const style = last && last.template === template ? last.text : DEFAULT_TEXT_STYLE[template];
  const text: TextLayer =
    template === 'none'
      ? { id: newId(), content: '', style: { ...style }, area: 'video', x: 540, y: 1500, start: 0, end: null }
      : { id: newId(), content: '', style: { ...style }, area: 'bar', x: 540, y: 0, start: 0, end: null };
  const wm = settings.watermark;
  return {
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    template,
    clips: [],
    texts: [text],
    audio: [],
    watermark: {
      enabled: wm.enabledByDefault && wm.text !== '',
      text: wm.text,
      position: wm.position,
      opacity: wm.opacity,
    },
  };
}

export function appendMedia(p: Project, metas: MediaMeta[]): Project {
  const added: Clip[] = metas.map((m) => ({
    id: newId(),
    mediaId: m.id,
    in: 0,
    out: m.kind === 'image' ? IMAGE_DEFAULT_DURATION : m.duration,
    speed: 1,
    volume: 1,
    muted: false,
    transform: { scale: 1, x: 0, y: 0 },
    effects: [],
    transitionToNext: null,
  }));
  return { ...p, clips: [...p.clips, ...added] };
}

export function trimClip(
  p: Project,
  clipId: string,
  edge: 'in' | 'out',
  sourceTime: number,
  mediaDuration: number,
): Project {
  // Images report duration 0; their source length is capped by IMAGE_MAX_DURATION.
  const upper = mediaDuration <= 0 ? IMAGE_MAX_DURATION : mediaDuration;
  return mapClip(p, clipId, (c) =>
    edge === 'in'
      ? { ...c, in: clamp(sourceTime, 0, c.out - MIN_SOURCE) }
      : { ...c, out: clamp(sourceTime, c.in + MIN_SOURCE, upper) },
  );
}

export function splitAt(p: Project, t: number): Project {
  const hit = locate(p, t);
  if (!hit) return p;
  const clip = p.clips[hit.index];
  const { local, source } = hit;
  if (local < MIN_SPLIT || clipDuration(clip) - local < MIN_SPLIT) return p;

  const first: Clip = {
    ...clip,
    out: source,
    transitionToNext: null,
    effects: clip.effects
      .filter((e) => e.start < local)
      .map((e) => ({ ...e, duration: Math.min(e.duration, local - e.start) })),
  };
  const second: Clip = {
    ...clip,
    id: newId(),
    in: source,
    effects: clip.effects.filter((e) => e.start >= local).map((e) => ({ ...e, start: e.start - local })),
  };
  const clips = [...p.clips.slice(0, hit.index), first, second, ...p.clips.slice(hit.index + 1)];
  return { ...p, clips: withoutLastTransition(clips) };
}

export function moveClip(p: Project, clipId: string, delta: -1 | 1): Project {
  const i = p.clips.findIndex((c) => c.id === clipId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= p.clips.length) return p;
  const clips = [...p.clips];
  [clips[i], clips[j]] = [clips[j], clips[i]];
  return { ...p, clips: withoutLastTransition(clips) };
}

export function removeClip(p: Project, clipId: string): Project {
  if (!p.clips.some((c) => c.id === clipId)) return p;
  return { ...p, clips: withoutLastTransition(p.clips.filter((c) => c.id !== clipId)) };
}

export function updateClip(
  p: Project,
  clipId: string,
  patch: Partial<Pick<Clip, 'speed' | 'volume' | 'muted' | 'transform'>>,
): Project {
  return mapClip(p, clipId, (c) => {
    const next: Clip = { ...c };
    if (patch.speed !== undefined) next.speed = clamp(patch.speed, 0.5, 3);
    if (patch.volume !== undefined) next.volume = clamp(patch.volume, 0, 2);
    if (patch.muted !== undefined) next.muted = patch.muted;
    if (patch.transform !== undefined) {
      next.transform = { ...patch.transform, scale: clamp(patch.transform.scale, 0.5, 4) };
    }
    return next;
  });
}

export function setTransition(p: Project, clipId: string, tr: Transition | null): Project {
  if (p.clips[p.clips.length - 1]?.id === clipId) return p;
  return mapClip(p, clipId, (c) => ({
    ...c,
    transitionToNext: tr && { ...tr, duration: clamp(tr.duration, 0.1, 1) },
  }));
}

export function addEffect(p: Project, clipId: string, type: EffectType, atLocal: number): Project {
  return mapClip(p, clipId, (c) => {
    const clipDur = clipDuration(c);
    const start = clamp(atLocal, 0, clipDur);
    const room = clipDur - start;
    const duration = type === 'slowZoom' ? room : Math.min(DEFAULT_EFFECT_DURATION[type], room);
    const effect: ClipEffect = { id: newId(), type, start, duration, intensity: 1 };
    return { ...c, effects: [...c.effects, effect] };
  });
}

export function updateEffect(
  p: Project,
  clipId: string,
  effectId: string,
  patch: Partial<Omit<ClipEffect, 'id' | 'type'>>,
): Project {
  const clip = p.clips.find((c) => c.id === clipId);
  if (!clip || !clip.effects.some((e) => e.id === effectId)) return p;
  const clipDur = clipDuration(clip);
  return mapClip(p, clipId, (c) => ({
    ...c,
    effects: c.effects.map((e) => {
      if (e.id !== effectId) return e;
      const start = clamp(patch.start ?? e.start, 0, clipDur);
      return {
        ...e,
        start,
        duration: clamp(patch.duration ?? e.duration, 0, clipDur - start),
        intensity: clamp(patch.intensity ?? e.intensity, 0, 2),
      };
    }),
  }));
}

export function removeEffect(p: Project, clipId: string, effectId: string): Project {
  const clip = p.clips.find((c) => c.id === clipId);
  if (!clip || !clip.effects.some((e) => e.id === effectId)) return p;
  return mapClip(p, clipId, (c) => ({ ...c, effects: c.effects.filter((e) => e.id !== effectId) }));
}

export function addText(p: Project, area: 'bar' | 'video', style: TextStyle): Project {
  const layer: TextLayer = {
    id: newId(),
    content: '',
    style,
    area,
    x: 540,
    y: area === 'bar' ? 0 : 960,
    start: 0,
    end: null,
  };
  return { ...p, texts: [...p.texts, layer] };
}

export function updateText(p: Project, id: string, patch: Partial<Omit<TextLayer, 'id'>>): Project {
  if (!p.texts.some((t) => t.id === id)) return p;
  return { ...p, texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) };
}

export function removeText(p: Project, id: string): Project {
  if (!p.texts.some((t) => t.id === id)) return p;
  return { ...p, texts: p.texts.filter((t) => t.id !== id) };
}

export function addAudio(p: Project, meta: MediaMeta, at: number): Project {
  const item: AudioItem = {
    id: newId(),
    mediaId: meta.id,
    in: 0,
    out: meta.duration,
    start: Math.max(0, at),
    volume: 1,
  };
  return { ...p, audio: [...p.audio, item] };
}

export function updateAudio(
  p: Project,
  id: string,
  patch: Partial<Omit<AudioItem, 'id' | 'mediaId'>>,
): Project {
  if (!p.audio.some((a) => a.id === id)) return p;
  return { ...p, audio: p.audio.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

export function removeAudio(p: Project, id: string): Project {
  if (!p.audio.some((a) => a.id === id)) return p;
  return { ...p, audio: p.audio.filter((a) => a.id !== id) };
}

export function duplicateProject(p: Project, now: number): Project {
  return {
    ...structuredClone(p),
    id: newId(),
    name: `${p.name} (עותק)`,
    createdAt: now,
    updatedAt: now,
    clips: p.clips.map((c) => ({
      ...structuredClone(c),
      id: newId(),
      effects: c.effects.map((e) => ({ ...e, id: newId() })),
    })),
    texts: p.texts.map((t) => ({ ...structuredClone(t), id: newId() })),
    audio: p.audio.map((a) => ({ ...a, id: newId() })),
  };
}

export function mediaIdsOf(p: Project): Set<string> {
  return new Set([...p.clips.map((c) => c.mediaId), ...p.audio.map((a) => a.mediaId)]);
}
