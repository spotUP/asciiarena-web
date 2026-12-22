import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The sidebar player stopped after one tune: the old UADE build could not reset
// after a rendered song, so every later load failed. The current DEViLBOX build
// fixes that, and with it the worklet protocol changed: companion files travel
// inside the load message (addCompanionFile is gone). These tests pin the
// protocol the player speaks to the worklet that ships in public/uade.

type Msg = { type: string; [k: string]: unknown };

class FakePort {
  sent: Msg[] = [];
  onmessage: ((e: { data: Msg }) => void) | null = null;
  postMessage(m: Msg) {
    this.sent.push(m);
    if (m.type === "init") queueMicrotask(() => this.onmessage?.({ data: { type: "ready" } }));
  }
  reply(data: Msg) {
    this.onmessage?.({ data });
  }
}

let port: FakePort;

beforeEach(() => {
  vi.resetModules();
  port = new FakePort();
  const node = { port, connect: vi.fn(), disconnect: vi.fn(), onprocessorerror: null };
  const audioNode = () => ({ connect: vi.fn(), gain: { value: 1 }, fftSize: 0, smoothingTimeConstant: 0 });
  vi.stubGlobal("AudioContext", class {
    sampleRate = 48000;
    destination = {};
    audioWorklet = { addModule: vi.fn(async () => {}) };
    createGain = audioNode;
    createAnalyser = audioNode;
    resume = vi.fn(async () => {});
  });
  vi.stubGlobal("AudioWorkletNode", function AudioWorkletNode() { return node; });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    arrayBuffer: async () => new ArrayBuffer(8),
    text: async () => (url.endsWith(".js") ? "var wasmBinary;" : ""),
  })));
});

afterEach(() => vi.unstubAllGlobals());

async function loadedPlayer() {
  const { getUadePlayer } = await import("@/lib/uade/uadePlayer");
  return getUadePlayer();
}

async function sentLoad(): Promise<Msg> {
  await vi.waitFor(() => expect(port.sent.some((m) => m.type === "load")).toBe(true));
  return port.sent.find((m) => m.type === "load")!;
}

describe("UADE player load", () => {
  it("sends the companion files inside the load message", async () => {
    const player = await loadedPlayer();
    const smpl = new Uint8Array([1, 2, 3]).buffer;
    const loading = player.load(new ArrayBuffer(4), "mdat.tune", [{ filename: "smpl.tune", buffer: smpl }]);
    const load = await sentLoad();
    port.reply({ type: "loaded", player: "TFMX" });
    await expect(loading).resolves.toMatchObject({ player: "TFMX" });

    const companions = load.companions as { filename: string; buffer: ArrayBuffer }[];
    expect(companions.map((c) => c.filename)).toEqual(["smpl.tune"]);
    expect(companions[0].buffer.byteLength).toBe(3);
    expect(port.sent.some((m) => m.type === "addCompanionFile")).toBe(false);
  });

  it("sends an empty companion set, so the last tune's files are dropped", async () => {
    const player = await loadedPlayer();
    const loading = player.load(new ArrayBuffer(4), "tune.mod");
    const load = await sentLoad();
    port.reply({ type: "loaded" });
    await loading;
    expect(load.companions).toEqual([]);
  });

  it("rejects when the worklet cannot play the tune", async () => {
    const player = await loadedPlayer();
    const loading = player.load(new ArrayBuffer(4), "bad.xyz");
    await sentLoad();
    port.reply({ type: "error", message: "UADE could not play: bad.xyz" });
    await expect(loading).rejects.toThrow("UADE could not play");
  });

  it("pins the shipped UADE glue to the worker environment", async () => {
    const { uadeTransform } = await import("@/lib/uade/uadePlayer");
    const glue = readFileSync(join(process.cwd(), "public/uade/UADE.js"), "utf8");
    const out = uadeTransform(glue);
    expect(out).toContain('var wasmBinary = Module["wasmBinary"];');
    const detected = [...out.matchAll(/ENVIRONMENT_IS_(WEB|WORKER|NODE)\s*=\s*([^;,\n]+)/g)].map((m) => `${m[1]}=${m[2]}`);
    expect(detected.length).toBeGreaterThan(0);
    for (const d of detected) expect(d).toMatch(/^(WORKER=true|WEB=false|NODE=false)$/);
  });
});
