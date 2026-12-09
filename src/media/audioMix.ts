import { ALL_FORMATS, AudioBufferSink, BlobSource, Input } from 'mediabunny';
import { clipStarts, totalDuration } from '../model/timeline';
import type { MediaMeta, Project } from '../model/types';

/** One piece of sound in the output: source range [sourceStart, sourceEnd] played from output time `at`. */
export interface AudioPlanItem {
  mediaId: string;
  sourceStart: number;
  sourceEnd: number;
  at: number;
  rate: number;
  gain: number;
}

const MIX_SAMPLE_RATE = 48000;
const MIX_CHANNELS = 2;
/** 3.008 s + 2.005333 s is exactly 240640 samples, but the float product is 240640.00000000003: no extra sample. */
const SAMPLE_EPSILON = 1e-6;

/** Audible clips (sound track, not muted, volume > 0) plus the audio items, cut so nothing runs past the end. */
export function planAudio(p: Project, metas: Map<string, MediaMeta>): AudioPlanItem[] {
  const plan: AudioPlanItem[] = [];
  const starts = clipStarts(p);
  p.clips.forEach((c, i) => {
    if (!metas.get(c.mediaId)?.hasAudio || c.muted || c.volume <= 0) return;
    plan.push({ mediaId: c.mediaId, sourceStart: c.in, sourceEnd: c.out, at: starts[i], rate: c.speed, gain: c.volume });
  });

  const total = totalDuration(p);
  for (const a of p.audio) {
    const sourceEnd = Math.min(a.out, a.in + (total - a.start));
    if (a.volume <= 0 || sourceEnd <= a.in) continue;
    plan.push({ mediaId: a.mediaId, sourceStart: a.in, sourceEnd, at: a.start, rate: 1, gain: a.volume });
  }
  return plan;
}

/** Decodes only [start, end] of the file's audio track, at its own sample rate. Null when there is no audio. */
export async function loadAudioSegment(blob: Blob, start: number, end: number): Promise<AudioBuffer | null> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryAudioTrack();
    if (!track) return null;
    let out: AudioBuffer | null = null;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
      out ??= new AudioBuffer({
        length: Math.max(1, Math.round((end - start) * buffer.sampleRate)),
        sampleRate: buffer.sampleRate,
        numberOfChannels: buffer.numberOfChannels,
      });
      // The first decoded chunk may begin before `start`: skip its head. Chunks past `end` lose their tail.
      const offset = Math.round((timestamp - start) * buffer.sampleRate);
      for (let ch = 0; ch < out.numberOfChannels; ch++) {
        const data = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1));
        const from = Math.max(0, -offset);
        const to = Math.min(data.length, out.length - offset);
        if (to > from) out.copyToChannel(data.subarray(from, to), ch, offset + from);
      }
    }
    return out;
  } finally {
    input.dispose();
  }
}

/** Mixes the plan offline into a 48 kHz stereo buffer `total` seconds long. Null when there is nothing to hear. */
export async function renderMix(
  plan: AudioPlanItem[],
  total: number,
  load: (i: AudioPlanItem) => Promise<AudioBuffer | null>,
): Promise<AudioBuffer | null> {
  if (plan.length === 0) return null;
  const length = Math.ceil(total * MIX_SAMPLE_RATE - SAMPLE_EPSILON);
  const ctx = new OfflineAudioContext(MIX_CHANNELS, length, MIX_SAMPLE_RATE);
  let scheduled = 0;
  for (const item of plan) {
    const buffer = await load(item); // one segment decoded at a time
    if (!buffer) continue;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = item.rate;
    const gain = ctx.createGain();
    gain.gain.value = item.gain;
    source.connect(gain).connect(ctx.destination);
    source.start(item.at);
    scheduled++;
  }
  return scheduled > 0 ? ctx.startRendering() : null;
}
