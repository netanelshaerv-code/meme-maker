import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A decoded frame as the fake decoder hands it out. */
interface FakeFrame {
  format: string | null;
  close: () => void;
}

const h = vi.hoisted(() => ({
  /** The config the encoder reports, as Mediabunny passes it on: Safari tags limited-range data full range. */
  encoderConfig: {
    codec: 'avc1.640028',
    description: new Uint8Array([1, 2, 3]),
    codedWidth: 1080,
    codedHeight: 1920,
    colorSpace: { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: true },
    hardwareAcceleration: 'prefer-hardware',
  },
  configs: [] as unknown[],
  frames: [] as FakeFrame[],
  /** Raw luma of the decoded white frame (plane 0). */
  luma: 255,
  /** Red of the decoded white frame once drawn to a 2D canvas. */
  red: 255,
  format: 'I420' as string | null,
  failDecode: 0,
}));

vi.mock('mediabunny', () => {
  class Output {
    addVideoTrack() {}
    async start() {}
    async finalize() {}
    async cancel() {}
  }
  class CanvasSource {
    constructor(
      _canvas: unknown,
      private readonly options: { onEncodedPacket: (packet: unknown, meta: unknown) => void },
    ) {}
    async add() {
      this.options.onEncodedPacket({ toEncodedVideoChunk: () => ({}) }, { decoderConfig: h.encoderConfig });
    }
    close() {}
  }
  return { Output, CanvasSource, Mp4OutputFormat: class {}, BufferTarget: class {}, Quality: class {} };
});

class FakeDecoder {
  state = 'unconfigured';
  constructor(private readonly init: { output: (frame: FakeFrame) => void }) {}
  configure(config: unknown) {
    h.configs.push(config);
    this.state = 'configured';
  }
  decode() {}
  async flush() {
    if (h.failDecode > 0) {
      h.failDecode--;
      throw new Error('decode failed');
    }
    const frame: FakeFrame & Record<string, unknown> = {
      format: h.format,
      visibleRect: { width: 4, height: 4 },
      displayWidth: 4,
      displayHeight: 4,
      allocationSize: () => 24, // I420 4x4: 16 luma + 2 x 4 chroma
      copyTo: async (data: Uint8Array) => {
        data.fill(128);
        data.fill(h.luma, 0, 16);
        return [{ offset: 0, stride: 4 }, { offset: 16, stride: 2 }, { offset: 20, stride: 2 }];
      },
      close: vi.fn(),
    };
    h.frames.push(frame);
    this.init.output(frame);
  }
  close() {
    this.state = 'closed';
  }
}

class FakeCanvas {
  getContext() {
    return {
      fillStyle: '',
      fillRect() {},
      drawImage() {},
      getImageData: () => ({ data: Uint8ClampedArray.of(h.red, h.red, h.red, 255) }),
    };
  }
}

type ColorRange = typeof import('../../src/media/colorRange');

/** A fresh module per test: the detection cache lives in module state. */
async function load(): Promise<ColorRange> {
  vi.resetModules();
  return import('../../src/media/colorRange');
}

beforeEach(() => {
  Object.assign(h, { configs: [], frames: [], luma: 255, red: 255, format: 'I420', failDecode: 0 });
  vi.stubGlobal('VideoDecoder', FakeDecoder);
  vi.stubGlobal('OffscreenCanvas', FakeCanvas);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('detectEncoderRange', () => {
  it('configures the decoder with an explicit full-range BT.709 colour space, not the encoder config', async () => {
    const { detectEncoderRange } = await load();
    await detectEncoderRange();
    expect(h.configs).toEqual([
      {
        codec: 'avc1.640028',
        description: h.encoderConfig.description,
        codedWidth: 1080,
        codedHeight: 1920,
        colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true },
      },
    ]);
  });

  it('reads the raw luma of an 8-bit YUV frame', async () => {
    h.luma = 235; // what Safari writes for white
    const { detectEncoderRange, detectEncoderFullRange } = await load();
    expect(await detectEncoderRange()).toEqual({ fullRange: false, sample: 235, via: 'yuv' });
    expect(await detectEncoderFullRange()).toBe(false);
    expect(h.frames.every((f) => vi.mocked(f.close).mock.calls.length === 1)).toBe(true);
  });

  it.each([null, 'BGRA', 'RGBA'])('reads red from a 2D canvas when the frame format is %s', async (format) => {
    h.format = format;
    h.red = 236;
    const { detectEncoderRange } = await load();
    expect(await detectEncoderRange()).toEqual({ fullRange: false, sample: 236, via: 'rgb' });
  });

  it('caches a successful measurement for the session', async () => {
    const { detectEncoderRange } = await load();
    const first = await detectEncoderRange();
    expect(await detectEncoderRange()).toBe(first);
    expect(h.configs).toHaveLength(1);
  });

  it('does not cache a failure: warns, assumes full range, and measures again next time', async () => {
    h.failDecode = 1;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { detectEncoderRange, detectEncoderFullRange } = await load();
    expect(await detectEncoderRange()).toEqual({ fullRange: true, sample: -1, via: 'error' });
    expect(warn).toHaveBeenCalledOnce();
    h.luma = 235;
    expect(await detectEncoderFullRange()).toBe(false);
    expect(h.configs).toHaveLength(2);
  });

  it('forceRgb takes the RGB path for a YUV frame and leaves the cache alone', async () => {
    h.luma = 235;
    h.red = 255;
    const { detectEncoderRange } = await load();
    expect(await detectEncoderRange({ forceRgb: true })).toEqual({ fullRange: true, sample: 255, via: 'rgb' });
    expect(await detectEncoderRange()).toEqual({ fullRange: false, sample: 235, via: 'yuv' });
    expect(h.configs).toHaveLength(2);
  });
});
