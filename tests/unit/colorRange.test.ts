import { describe, it, expect } from 'vitest';
import { isFullRangeSample, setColrFullRange } from '../../src/media/colorRange';

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u16 = (n: number) => Uint8Array.of(n >> 8, n & 255);

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(payload);
  const out = concat([new Uint8Array(4), ascii(type), body]);
  new DataView(out.buffer).setUint32(0, out.length);
  return out;
}

/** size = 1, then a 64-bit largesize after the type. */
function largeBox(type: string, payload: Uint8Array): Uint8Array {
  const out = concat([new Uint8Array(4), ascii(type), new Uint8Array(8), payload]);
  const view = new DataView(out.buffer);
  view.setUint32(0, 1);
  view.setUint32(8, 0); // high 32 bits
  view.setUint32(12, out.length);
  return out;
}

/** 19-byte nclx colr box: bt709 primaries, sRGB transfer, bt709 matrix, then the flags byte. */
const colr = (flags: number) => box('colr', ascii('nclx'), u16(1), u16(13), u16(1), Uint8Array.of(flags));

const ftyp = box('ftyp', ascii('isom'), new Uint8Array(4));
// Media data that happens to look exactly like a colr box: it must never be touched.
const mdatPayload = concat([colr(0x80), ascii('junk-colr-nclx'), Uint8Array.of(0x80, 0x00, 0xff)]);
const moov = (flags: number) => box('moov', box('mvhd', new Uint8Array(12)), box('trak', box('mdia', colr(flags))));

describe('setColrFullRange', () => {
  it('clears the full-range bit of the colr box in moov and leaves mdat alone', () => {
    const mdat = box('mdat', mdatPayload);
    const bytes = concat([ftyp, mdat, moov(0x80)]);
    const mdatBefore = bytes.slice(ftyp.length, ftyp.length + mdat.length);

    expect(setColrFullRange(bytes, false)).toBe(1);
    expect(bytes[bytes.length - 1]).toBe(0x00); // the colr box is the last 19 bytes
    expect(bytes.slice(ftyp.length, ftyp.length + mdat.length)).toEqual(mdatBefore);
  });

  it('sets the full-range bit', () => {
    const bytes = concat([ftyp, box('mdat', mdatPayload), moov(0x00)]);
    expect(setColrFullRange(bytes, true)).toBe(1);
    expect(bytes[bytes.length - 1]).toBe(0x80);
  });

  it('returns 0 without a moov box', () => {
    const mdatToEof = box('mdat', mdatPayload);
    new DataView(mdatToEof.buffer).setUint32(0, 0); // size 0: the box runs to the end of the file
    const bytes = concat([ftyp, mdatToEof]);
    const before = bytes.slice();
    expect(setColrFullRange(bytes, false)).toBe(0);
    expect(bytes).toEqual(before);
  });

  it('walks past a 64-bit largesize mdat', () => {
    const mdat = largeBox('mdat', mdatPayload);
    const bytes = concat([ftyp, mdat, moov(0x80)]);
    const mdatBefore = bytes.slice(ftyp.length, ftyp.length + mdat.length);
    expect(setColrFullRange(bytes, false)).toBe(1);
    expect(bytes[bytes.length - 1]).toBe(0x00);
    expect(bytes.slice(ftyp.length, ftyp.length + mdat.length)).toEqual(mdatBefore);
  });
});

describe('isFullRangeSample', () => {
  it('reads white at 245 or more as full range, below as limited range', () => {
    expect(isFullRangeSample(255)).toBe(true); // full-range white
    expect(isFullRangeSample(245)).toBe(true);
    expect(isFullRangeSample(244)).toBe(false);
    expect(isFullRangeSample(235)).toBe(false); // limited-range white
  });
});
