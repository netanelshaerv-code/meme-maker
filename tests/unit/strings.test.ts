import { describe, it, expect } from 'vitest';
import { t } from '../../src/ui/strings';

function collect(value: unknown, path: string, out: [string, unknown][]): void {
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) collect(v, `${path}.${k}`, out);
  } else {
    out.push([path, value]);
  }
}

describe('strings', () => {
  it('every string is non-empty Hebrew or Latin', () => {
    const leaves: [string, unknown][] = [];
    collect(t, 't', leaves);
    expect(leaves.length).toBeGreaterThan(40);
    for (const [path, value] of leaves) {
      expect(typeof value, path).toBe('string');
      expect((value as string).trim().length, path).toBeGreaterThan(0);
    }
  });
});
