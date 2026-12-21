"use client";

import { useEffect, useRef } from "react";
import { CRT_PARAMS, scanlineGain, useCrtStyle, useCrtValues } from "@/lib/crtStyle";
import { CRT_VERTEX, crtFragment } from "@/lib/crtShaders";

/** Full-screen CRT layer. Draws nothing when the browser has no WebGL. */
export default function CrtOverlay() {
  const style = useCrtStyle();
  const values = useCrtValues(style);
  const hostRef = useRef<HTMLDivElement>(null);
  // The draw loop reads this, so moving a slider does not rebuild the WebGL context.
  const valuesRef = useRef(values);
  useEffect(() => { valuesRef.current = values; });

  useEffect(() => {
    // A new canvas per run: cleanup gives up its context, which a canvas cannot get back.
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "display:block;width:100%;height:100%";
    const gl = canvas.getContext("webgl");
    if (!gl) return;
    hostRef.current?.appendChild(canvas);

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, CRT_VERTEX],
      [gl.FRAGMENT_SHADER, crtFragment(style)],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      console.error("CRT shader failed:", gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);

    // One triangle that covers the whole screen.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const time = gl.getUniformLocation(program, "u_time");
    const height = gl.getUniformLocation(program, "u_height");
    const scroll = gl.getUniformLocation(program, "u_scroll");

    const strengths = CRT_PARAMS[style].map(({ key }) => ({ key, at: gl.getUniformLocation(program, `u_${key}`) }));

    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let applied = "";
    let drawn = "";
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Only the rolling band moves by itself. Every time factor in the shaders is a whole
      // number, so they all repeat at 2 pi.
      const moving = (valuesRef.current.band ?? 0) > 0 && !reducedMotion.matches;
      const seconds = moving ? (now / 1000) % (2 * Math.PI) : 0;
      // Lines repeat every 2 px; the remainder keeps the number small on long pages.
      const offset = window.scrollY % 2;
      // Redrawing an unchanged picture kept the GPU about 25% busy on an idle page.
      const picture = [
        window.innerWidth, window.innerHeight, devicePixelRatio, seconds, offset,
        ...strengths.map(({ key }) => valuesRef.current[key]),
      ].join();
      if (picture === drawn) return;
      drawn = picture;
      const w = Math.round(window.innerWidth * devicePixelRatio);
      const h = Math.round(window.innerHeight * devicePixelRatio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.uniform1f(time, seconds);
      gl.uniform1f(height, window.innerHeight);
      gl.uniform1f(scroll, offset);
      for (const { key, at } of strengths) gl.uniform1f(at, (valuesRef.current[key] ?? 0) / 100);
      // Brightens the page behind the canvas; a filter on the page itself would break its fixed bars.
      // Brightening clips bright channels, which washes colors out. Saturating by the same factor
      // cancels the average loss on the site palette; greys do not change.
      const gain = scanlineGain(valuesRef.current.lines ?? 0, devicePixelRatio).toFixed(3);
      const filter = `brightness(${gain}) saturate(${gain})`;
      if (filter !== applied) {
        applied = filter;
        hostRef.current?.style.setProperty("backdrop-filter", filter);
        hostRef.current?.style.setProperty("-webkit-backdrop-filter", filter);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      canvas.remove();
      // Browsers cap live WebGL contexts, and this remounts on page changes.
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [style]);

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, zIndex: 999999, pointerEvents: "none" }}
    />
  );
}
