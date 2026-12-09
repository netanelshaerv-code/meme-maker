/** Shaders of the compositor. Every position and radius is in 1080x1920 canvas pixels. */

export const BAND_COUNT = 16;

export const VERTEX_SRC = `#version 300 es
in vec2 aPos; // unit quad, (0,0) = top-left of the image
uniform vec4 uRect;     // x, y, w, h of the quad
uniform vec2 uPivot;    // center of the video area
uniform float uScale;
uniform float uRot;     // radians, clockwise on screen
uniform vec2 uOffset;
uniform vec2 uCanvas;
out vec2 vUv;
out vec2 vPos;
void main() {
  vec2 p = uRect.xy + aPos * uRect.zw;
  vec2 d = (p - uPivot) * uScale;
  float c = cos(uRot);
  float s = sin(uRot);
  d = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  p = uPivot + d + uOffset;
  vUv = aPos;
  vPos = p;
  gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
}
`;

export const FRAGMENT_SRC = `#version 300 es
precision highp float;
const int MODE_CLIP = 0;
const int MODE_SOLID = 1;
const int MODE_OVERLAY = 2;
const float PI = 3.14159265;
uniform sampler2D uTex;
uniform int uMode;
uniform vec4 uColor;        // straight rgb + alpha, for MODE_SOLID
uniform vec4 uRect;         // the clip quad before the fx transform (px)
uniform vec2 uVideoY;       // y and height of the video area (px)
uniform float uBlur;        // px
uniform float uMotion;      // px
uniform float uSplit;       // px
uniform float uBand[${BAND_COUNT}];  // horizontal glitch offset per band (px)
in vec2 vUv;
in vec2 vPos;
out vec4 outColor;

vec2 blurTap(int i) {
  if (i == 0) return vec2(0.0);
  int k = i - 1;                       // 12 taps: two rings of 6
  float ring = k < 6 ? 0.5 : 1.0;
  float a = float(k % 6) * PI / 3.0 + (k < 6 ? 0.0 : PI / 6.0);
  return vec2(cos(a), sin(a)) * ring;
}

void main() {
  if (uMode == MODE_SOLID) {
    outColor = vec4(uColor.rgb * uColor.a, uColor.a);
    return;
  }
  if (uMode == MODE_OVERLAY) {
    outColor = texture(uTex, vUv); // premultiplied alpha
    return;
  }
  float band = clamp(floor((vPos.y - uVideoY.x) / uVideoY.y * float(${BAND_COUNT})), 0.0, float(${BAND_COUNT - 1}));
  vec2 uv = vUv;
  uv.x -= uBand[int(band)] / uRect.z;
  vec2 px = vec2(1.0 / uRect.z, 1.0 / uRect.w);
  float sp = uSplit * px.x;
  int nb = uBlur > 0.0 ? 13 : 1;
  int nm = uMotion > 0.0 ? 9 : 1;
  vec3 acc = vec3(0.0);
  float n = 0.0;
  for (int i = 0; i < 13; i++) {
    if (i >= nb) break;
    vec2 bo = blurTap(i) * uBlur * px;
    for (int j = 0; j < 9; j++) {
      if (j >= nm) break;
      float mx = (float(j) - 4.0) / 4.0 * uMotion * px.x;
      vec2 q = uv + bo + vec2(mx, 0.0);
      if (uSplit != 0.0) {
        acc += vec3(texture(uTex, q + vec2(sp, 0.0)).r, texture(uTex, q).g, texture(uTex, q - vec2(sp, 0.0)).b);
      } else {
        acc += texture(uTex, q).rgb;
      }
      n += 1.0;
    }
  }
  outColor = vec4(acc / n, 1.0);
}
`;
