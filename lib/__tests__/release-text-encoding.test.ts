import { describe, it, expect } from "vitest";
import { decodeReleaseText, utf8ToLatin1 } from "@/lib/releaseText";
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

describe("utf8ToLatin1 (upload repair)", () => {
  const amiga = "´·». __/¬\\__ .«·´ °±²\n".repeat(20);
  const latin1 = new Uint8Array(Buffer.from(amiga, "latin1"));

  it("turns UTF-8 Amiga art back into the original Latin-1 bytes, BOM or not", () => {
    expect(utf8ToLatin1(new TextEncoder().encode(amiga))).toEqual(latin1);
    expect(utf8ToLatin1(new TextEncoder().encode("\ufeff" + amiga))).toEqual(latin1);
  });

  it("leaves Latin-1, CP437, Unicode box art and binary untouched", () => {
    const cp437 = encodeCp437("╒│ ╔║ ═╡ ╚╗\n".repeat(20));
    const unicode = new TextEncoder().encode("╒═══╕ ░▒▓█\n".repeat(20));
    const binary = new Uint8Array([0x50, 0x4b, 3, 4, 0, 0xff, 0x80]);
    for (const bytes of [latin1, cp437, unicode, binary]) expect(utf8ToLatin1(bytes)).toBe(bytes);
  });
});
