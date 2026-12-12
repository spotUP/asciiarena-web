// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { loadAnsi } from "@/components/ui/AnsiEditor/engine/file.js";
import { artFromBytes, artFromText, MAX_PASTE_BYTES, pasteBytes, pasteProblem, restoreEscapes } from "@/lib/paste";

const latin1 = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));

describe("pasted text", () => {
  it("keeps plain ASCII as text, brackets and Latin-1 included", () => {
    const art = " __/\\__ [2] [A]\r\n\\_ ¯· _/";
    expect(artFromText(art, false)).toEqual({ kind: "ascii", content: " __/\\__ [2] [A]\n\\_ ¯· _/" });
  });

  it("restores escapes that copying lost", () => {
    for (const p of ["", "←", "␛", "\\e", "\\033", "\\x1b"]) {
      expect(restoreEscapes(`${p}[0;1;36mhi${p}[m`)).toBe("\x1b[0;1;36mhi\x1b[m");
    }
  });

  it("encodes ANSI for the font that will draw it", () => {
    expect([...pasteBytes(artFromText("\x1b[31m█", false))]).toEqual([...latin1("\x1b[31m\xdb")]);
    expect([...pasteBytes(artFromText("\x1b[31m¯", true))]).toEqual([...latin1("\x1b[31m\xaf")]);
  });

  it("draws full 80 column lines without blank lines between them", () => {
    const art = artFromText(`${"█".repeat(80)}\n${"█".repeat(80)}`, false);
    expect(art.kind).toBe("ansi");
    expect(loadAnsi(pasteBytes(art)).height).toBe(2);
  });
});

describe("files", () => {
  it("keeps ANSI bytes exact, SAUCE included", () => {
    const bytes = latin1("\x1b[1;31mart\x1aSAUCE00" + "\0".repeat(121));
    const art = artFromBytes(bytes)!;
    expect(art.kind).toBe("ansi");
    expect([...pasteBytes(art)]).toEqual([...bytes]);
    expect(pasteProblem(art)).toBeNull();
  });

  it("refuses binary files", () => {
    expect(artFromBytes(latin1("\x89PNG\r\n\0\0\0"))).toBeNull();
  });
});

describe("pasteProblem", () => {
  it("refuses empty, oversized and binary content", () => {
    expect(pasteProblem({ kind: "ascii", content: " \n" })).toMatch(/first/);
    expect(pasteProblem({ kind: "ascii", content: "x".repeat(MAX_PASTE_BYTES + 1) })).toMatch(/256 KB/);
    expect(pasteProblem({ kind: "ansi", content: btoa("a\0b") })).toMatch(/does not look/);
  });
});
