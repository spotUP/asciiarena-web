// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import CrtOverlay from "@/components/layout/CrtOverlay";
import { scanlineGain, setCrtStyle, setCrtValues } from "@/lib/crtStyle";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("swaps the shader when the style changes and frees every WebGL context", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const sources: string[] = [];
  const loseContext = vi.fn();
  const uniforms = new Map<string, number>();
  const drawArrays = vi.fn();
  const gl = new Proxy({}, {
    get: (_t, key) => {
      if (key === "shaderSource") return (_s: unknown, source: string) => sources.push(source);
      if (key === "getUniformLocation") return (_p: unknown, name: string) => name;
      if (key === "uniform1f") return (name: string, value: number) => uniforms.set(name, value);
      if (key === "drawArrays") return drawArrays;
      if (key === "getExtension") return () => ({ loseContext });
      return () => 1;
    },
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(gl as never);

  const box = document.createElement("div");
  const root = createRoot(box);
  await act(async () => root.render(<CrtOverlay />));
  const first = sources.at(-1);
  await act(async () => setCrtStyle("serenity"));

  expect(sources.at(-1)).not.toBe(first);
  expect(box.querySelectorAll("canvas")).toHaveLength(1);
  expect(loseContext).toHaveBeenCalledTimes(1);

  // A slider reaches the shader without a new WebGL context, and cannot pass its limit.
  await act(async () => setCrtValues("serenity", { edge: 140, lines: 40 }));
  await vi.waitFor(() => expect(uniforms.get("u_edge")).toBe(1));
  expect(uniforms.get("u_lines")).toBe(0.4);
  expect(uniforms.get("u_variation")).toBe(0.1);
  expect(loseContext).toHaveBeenCalledTimes(1);

  // An unchanged picture is not drawn again; the rolling band is.
  const frames = () => new Promise(done => setTimeout(done, 100));
  drawArrays.mockClear();
  await frames();
  expect(drawArrays).not.toHaveBeenCalled();
  await act(async () => { setCrtStyle("crtfilter"); setCrtValues("crtfilter", { band: 5 }); });
  await frames();
  expect(drawArrays.mock.calls.length).toBeGreaterThan(2);
  loseContext.mockClear();

  expect(scanlineGain(0, 2)).toBe(1);
  expect(scanlineGain(100, 1)).toBeCloseTo(1.37, 2);
  expect(scanlineGain(100, 2)).toBeCloseTo(1.6, 1);

  act(() => root.unmount());
  expect(loseContext).toHaveBeenCalledTimes(1);
});
