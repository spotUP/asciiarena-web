import { describe, it, expect } from "vitest";
import { decodeReleaseText } from "@/lib/releaseText";
import { encodeCp437 } from "@/lib/cp437";

describe("decodeReleaseText (auto)", () => {
  it("keeps genuine UTF-8 Amiga art (DS!-1555.txt showed ´ as ┬┤)", () => {
    const art = "´·». __/¬\\__ .«·´\n".repeat(20);
    expect(decodeReleaseText(new TextEncoder().encode(art), "auto")).toBe(art);
  });

  it("keeps genuine UTF-8 box and block art", () => {
    const art = "╒═══╕ ░▒▓█\n".repeat(20);
    expect(decodeReleaseText(new TextEncoder().encode(art), "auto")).toBe(art);
  });

  it("still reads CP437 box art that happens to be valid UTF-8 as CP437", () => {
    const art = "╒│ ╔║ ═╡ ╚╗\n".repeat(20);
    const bytes = encodeCp437(art);
    // Guard the premise: these bytes must survive a strict UTF-8 decode.
    expect(() => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).not.toThrow();
    expect(decodeReleaseText(bytes, "auto")).toBe(art);
  });

  it("reads Amiga Latin-1 bytes as Latin-1", () => {
    const art = "´·». __/¬\\__ .«·´\n".repeat(20);
    expect(decodeReleaseText(new Uint8Array(Buffer.from(art, "latin1")), "auto")).toBe(art);
  });
});
