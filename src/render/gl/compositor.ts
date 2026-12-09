import { CANVAS } from '../../model/types';
import { noise, type FrameFx } from '../effects';
import type { FrameLayout, Rect } from '../layout';
import { BAND_COUNT, FRAGMENT_SRC, VERTEX_SRC } from './shaders';

export interface DrawInput {
  source: TexImageSource | null;
  sourceW: number;
  sourceH: number;
  drawRect: Rect;
  fx: FrameFx;
  layout: FrameLayout;
  overlay: TexImageSource | null;
  /** Bump when the overlay content changes. Undefined: the overlay is uploaded on every draw. */
  overlayVersion?: number;
}

type Canvas = HTMLCanvasElement | OffscreenCanvas;

const MODE_CLIP = 0;
const MODE_SOLID = 1;
const MODE_OVERLAY = 2;

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Draws every output frame, for both the preview and the export. All inputs are in 1080x1920 canvas px. */
export class Compositor {
  private readonly gl: WebGL2RenderingContext;
  private readonly scale: number;
  private readonly width: number;
  private readonly height: number;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly clipTex: WebGLTexture;
  private readonly overlayTex: WebGLTexture;
  private readonly u: Record<string, WebGLUniformLocation | null> = {};
  private lastOverlay: TexImageSource | null = null;
  private lastOverlayVersion: number | undefined = undefined;
  private readonly bands = new Float32Array(BAND_COUNT);

  constructor(canvas: Canvas, opts: { scale?: number; preserveDrawingBuffer?: boolean } = {}) {
    this.scale = opts.scale ?? 1;
    this.width = Math.round(CANVAS.width * this.scale);
    this.height = Math.round(CANVAS.height * this.scale);
    canvas.width = this.width;
    canvas.height = this.height;
    const gl = (canvas as HTMLCanvasElement).getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;

    this.program = this.createProgram();
    for (const name of [
      'uTex', 'uMode', 'uColor', 'uRect', 'uVideoY', 'uBlur', 'uMotion', 'uSplit', 'uBand',
      'uPivot', 'uScale', 'uRot', 'uOffset', 'uCanvas',
    ]) {
      this.u[name] = gl.getUniformLocation(this.program, name);
    }

    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.clipTex = this.createTexture();
    this.overlayTex = this.createTexture();

    gl.useProgram(this.program);
    gl.uniform1i(this.u.uTex, 0);
    gl.uniform2f(this.u.uCanvas, CANVAS.width, CANVAS.height);
    gl.viewport(0, 0, this.width, this.height);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  draw(input: DrawInput): void {
    const { gl } = this;
    const { source, drawRect, fx, layout, overlay } = input;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);

    // 1. background
    gl.disable(gl.SCISSOR_TEST);
    const [r, g, b] = hexToRgb(layout.bgColor);
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 2. confine everything that follows to the video area
    const v = layout.video;
    const sx = Math.round(v.x * this.scale);
    const sy = Math.round(v.y * this.scale);
    const sr = Math.round((v.x + v.w) * this.scale);
    const sb = Math.round((v.y + v.h) * this.scale);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(sx, this.height - sb, sr - sx, sb - sy);

    // 3-4. the clip, with motion and effects
    if (source) {
      gl.bindTexture(gl.TEXTURE_2D, this.clipTex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      for (let i = 0; i < BAND_COUNT; i++) {
        this.bands[i] =
          Math.abs(noise(fx.seed + i)) > 0.5 ? noise(fx.seed * BAND_COUNT + i) * 60 * fx.glitch : 0;
      }
      gl.uniform1i(this.u.uMode, MODE_CLIP);
      gl.uniform4f(this.u.uRect, drawRect.x, drawRect.y, drawRect.w, drawRect.h);
      gl.uniform2f(this.u.uVideoY, v.y, v.h);
      gl.uniform2f(this.u.uPivot, v.x + v.w / 2, v.y + v.h / 2);
      gl.uniform1f(this.u.uScale, fx.scale);
      gl.uniform1f(this.u.uRot, (fx.rotation * Math.PI) / 180);
      gl.uniform2f(this.u.uOffset, fx.offsetX, fx.offsetY);
      gl.uniform1f(this.u.uBlur, fx.blur);
      gl.uniform1f(this.u.uMotion, fx.motionBlurX);
      gl.uniform1f(this.u.uSplit, fx.rgbSplit);
      gl.uniform1fv(this.u.uBand, this.bands);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // 5. white flash, still inside the scissor
    if (fx.flash > 0) {
      gl.enable(gl.BLEND);
      this.drawSolid(v, [1, 1, 1, fx.flash]);
    }

    // 6. bar and overlay are never touched by fx
    gl.disable(gl.SCISSOR_TEST);
    if (layout.bar && layout.barColor) {
      gl.disable(gl.BLEND);
      const [br, bg, bb] = hexToRgb(layout.barColor);
      this.drawSolid(layout.bar, [br, bg, bb, 1]);
    }
    if (overlay) {
      gl.enable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, this.overlayTex);
      if (
        input.overlayVersion === undefined ||
        overlay !== this.lastOverlay ||
        input.overlayVersion !== this.lastOverlayVersion
      ) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overlay);
        this.lastOverlay = overlay;
        this.lastOverlayVersion = input.overlayVersion;
      }
      this.setIdentityTransform({ x: 0, y: 0, w: CANVAS.width, h: CANVAS.height });
      gl.uniform1i(this.u.uMode, MODE_OVERLAY);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /** RGBA 0-255 at a 1080x1920 coordinate (top-left origin). */
  readPixel(x: number, y: number): [number, number, number, number] {
    const { gl } = this;
    const px = Math.min(this.width - 1, Math.max(0, Math.floor(x * this.scale)));
    const py = Math.min(this.height - 1, Math.max(0, Math.floor(y * this.scale)));
    const out = new Uint8Array(4);
    gl.readPixels(px, this.height - 1 - py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return [out[0], out[1], out[2], out[3]];
  }

  dispose(): void {
    const { gl } = this;
    gl.deleteTexture(this.clipTex);
    gl.deleteTexture(this.overlayTex);
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
    // iOS Safari caps live WebGL contexts: release this one right away
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private drawSolid(rect: Rect, color: [number, number, number, number]): void {
    const { gl } = this;
    this.setIdentityTransform(rect);
    gl.uniform1i(this.u.uMode, MODE_SOLID);
    gl.uniform4f(this.u.uColor, color[0], color[1], color[2], color[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private setIdentityTransform(rect: Rect): void {
    const { gl } = this;
    gl.uniform4f(this.u.uRect, rect.x, rect.y, rect.w, rect.h);
    gl.uniform2f(this.u.uPivot, 0, 0);
    gl.uniform1f(this.u.uScale, 1);
    gl.uniform1f(this.u.uRot, 0);
    gl.uniform2f(this.u.uOffset, 0, 0);
  }

  private createTexture(): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  private createProgram(): WebGLProgram {
    const { gl } = this;
    const compile = (type: number, src: string): WebGLShader => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`Shader compile failed: ${log}`);
      }
      return sh;
    };
    const shaders: WebGLShader[] = [];
    const program = gl.createProgram()!;
    try {
      shaders.push(compile(gl.VERTEX_SHADER, VERTEX_SRC));
      shaders.push(compile(gl.FRAGMENT_SHADER, FRAGMENT_SRC));
      for (const sh of shaders) gl.attachShader(program, sh);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(`Program link failed: ${gl.getProgramInfoLog(program)}`);
      }
    } catch (e) {
      gl.deleteProgram(program);
      throw e;
    } finally {
      for (const sh of shaders) gl.deleteShader(sh);
    }
    return program;
  }
}
