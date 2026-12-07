import type { Clip, Project } from './types';

/** Length of a clip in the output: its source range divided by its speed. */
export function clipDuration(c: Clip): number {
  return (c.out - c.in) / c.speed;
}

/** Output start time of each clip. Clips play back to back; transitions do not change timing. */
export function clipStarts(p: Project): number[] {
  const starts: number[] = [];
  let t = 0;
  for (const c of p.clips) {
    starts.push(t);
    t += clipDuration(c);
  }
  return starts;
}

export function totalDuration(p: Project): number {
  return p.clips.reduce((sum, c) => sum + clipDuration(c), 0);
}

/**
 * Finds which clip plays at output time t. Each clip covers the half-open range
 * [start, start + duration), so t === totalDuration and negative t return null.
 */
export function locate(
  p: Project,
  t: number,
): { index: number; local: number; source: number } | null {
  if (t < 0) return null;
  const starts = clipStarts(p);
  for (let index = 0; index < p.clips.length; index++) {
    const clip = p.clips[index];
    const start = starts[index];
    const duration = clipDuration(clip);
    if (t >= start && t < start + duration) {
      const local = t - start;
      return { index, local, source: clip.in + local * clip.speed };
    }
  }
  return null;
}
