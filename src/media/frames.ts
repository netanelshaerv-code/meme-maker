import { ALL_FORMATS, BlobSource, CanvasSink, Input, type WrappedCanvas } from 'mediabunny';
import type { MediaMeta } from '../model/types';

export interface ClipFrame {
  image: TexImageSource;
  width: number;
  height: number;
}

interface VideoDecoding {
  input: Input;
  sink: CanvasSink;
  firstTimestamp: number;
}

/**
 * Decoded frames of one clip, for the export. A video decodes into a pool of 2 canvases (display size,
 * rotation applied); an image is one ImageBitmap yielded for every time. Call dispose() when done.
 */
export class ClipFrameReader {
  private constructor(
    private readonly video: VideoDecoding | null,
    private readonly bitmap: ImageBitmap | null,
  ) {}

  static async open(blob: Blob, meta: MediaMeta): Promise<ClipFrameReader> {
    if (meta.kind === 'image') return new ClipFrameReader(null, await createImageBitmap(blob));
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('no video track');
      const sink = new CanvasSink(track, { poolSize: 2 });
      return new ClipFrameReader({ input, sink, firstTimestamp: await track.getFirstTimestamp() }, null);
    } catch (e) {
      input.dispose();
      throw e;
    }
  }

  /** One frame per requested source time, in order. A frame is valid until the next one is pulled. */
  async *frames(sourceTimes: number[]): AsyncGenerator<ClipFrame> {
    if (this.bitmap) {
      const { width, height } = this.bitmap;
      for (let i = 0; i < sourceTimes.length; i++) yield { image: this.bitmap, width, height };
      return;
    }
    const { sink, firstTimestamp } = this.video!;
    // Times before the first frame would decode to null.
    const times = sourceTimes.map((t) => Math.max(t, firstTimestamp));
    let last: WrappedCanvas | null = null;
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      last = wrapped ?? last; // no frame (past the end): keep showing the last one
      if (!last) throw new Error('no video frame');
      yield { image: last.canvas, width: last.canvas.width, height: last.canvas.height };
    }
  }

  dispose(): void {
    this.bitmap?.close();
    this.video?.input.dispose();
  }
}
