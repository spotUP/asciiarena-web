/*
 * CRT shaders drawn as a see-through layer over the page.
 *
 * Browsers do not let WebGL read the rendered page, so these keep only the
 * part of each shader that darkens the picture. Steps that resample or recolour
 * the source image (bending, colour fringing, bloom, saturation) cannot run here.
 *
 * Each mask() returns how much light passes at uv (0,0 = top left), 0 to 1.
 *
 * The scanlines follow the site's pixel grid, not the originals' line counts.
 * One Topaz pixel is 1 x 2 CSS px, so scanline() repeats every 2 CSS px and
 * scrolls with the page: the first px of each font row is lit, the second dark.
 *
 * crtfilter: adapted from https://github.com/Ichiaka/CRTFilter
 *   Copyright (c) 2025 Aka
 * serenity: adapted from https://github.com/gingerbeardman/webgl-crt-shader
 *   Copyright (c) 2025 Matt Sephton @gingerbeardman
 *
 * Both under the MIT License:
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * edgeless: written from the formulas described in
 *   https://edgelesslab.com/blog/crt-shader-webgl-crt/
 */
import type { CrtStyle } from "./crtStyle";

export const CRT_VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_position.x, -a_position.y) * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

// The u_<key> strengths come from CRT_PARAMS; its initial values are the originals',
// except where a comment says otherwise.
const MASKS: Record<CrtStyle, string> = {
  // The original's lines roll; these stand still on the grid. Its rolling band
  // (5% there) starts at 0. The flicker of this one and serenity is left out.
  crtfilter: `
float mask(vec2 uv) {
  float light = 1.0 - u_band * abs(sin(uv.y * 50.0 + u_time * 10.0));
  return light * (1.0 - u_lines * (1.0 - scanline(uv)));
}`,
  serenity: `
float mask(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  p *= 1.0 + dot(p, p) * 0.15 * 0.25;
  // The curve shapes the edge shading only; curved lines would leave the grid.
  float adaptive = 1.0 - (sin(uv.y * 30.0) * 0.5 + 0.5) * u_variation;
  float light = 1.0 - (1.0 - scanline(uv)) * u_lines * adaptive;
  float edge = max(abs(p.x), abs(p.y));
  return light * (1.0 - edge * edge * u_edge);
}`,
  // Published version goes fully black between lines; half depth keeps text readable.
  edgeless: `
float mask(vec2 uv) {
  return (1.0 - u_lines * (1.0 - scanline(uv))) * (1.0 - length(uv - 0.5) * u_edge);
}`,
};

export function crtFragment(style: CrtStyle): string {
  return `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform float u_time;
uniform float u_height;
uniform float u_scroll;
uniform float u_lines;
uniform float u_variation;
uniform float u_band;
uniform float u_edge;
// 1 in the middle of the lit px, 0 in the middle of the dark px.
float scanline(vec2 uv) {
  return sin((uv.y * u_height + u_scroll) * 3.14159265) * 0.5 + 0.5;
}
${MASKS[style]}
void main() {
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - clamp(mask(v_uv), 0.0, 1.0));
}`;
}
