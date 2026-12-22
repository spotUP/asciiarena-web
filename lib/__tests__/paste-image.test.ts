import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { toBase64 } from "@/lib/cp437";
import { PREVIEW_MAX, type PasteArt } from "@/lib/paste";
import { renderPastePreview } from "@/lib/pasteImage";

const ansi = (text: string): PasteArt => ({
  kind: "ansi",
  content: toBase64(Uint8Array.from(text, c => c.charCodeAt(0))),
});

async function look(art: PasteArt, font: string | null = null) {
  const png = await renderPastePreview(art, font);
  const { width, height } = await sharp(png).metadata();
  const { channels } = await sharp(png).stats();
  return { size: { width, height }, max: channels.slice(0, 3).map(c => c.max) };
}

describe("renderPastePreview", () => {
  it("draws ASCII in light grey, also when it is wider than 80 columns", async () => {
    for (const content of ["\n\n  /\\_/\\\n ( o.o )", "#".repeat(200), "\t│ box │"]) {
      const { size, max } = await look({ kind: "ascii", content });
      expect(size.width).toBeLessThanOrEqual(PREVIEW_MAX.width);
      expect(max[0]).toBeGreaterThan(150);
    }
  });

  it("draws ANSI in its colours", async () => {
    const { max } = await look(ansi("\x1b[0;31m\xdb\xdb\xdb"), "mOsOul");
    expect(max[0]).toBeGreaterThan(150);
    expect(max[2]).toBeLessThan(50);
  });

  it("shows the whole art, not only the top", async () => {
    const content = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n");
    const { size } = await look({ kind: "ascii", content });
    // 100 rows of 16 pixels, scaled down by the same factor as the width.
    expect(size.height! / size.width!).toBeGreaterThan(1);
  });

  it("stops early on art that scrolls for ever", async () => {
    const start = performance.now();
    const { size } = await look(ansi(`\x1b[1mtop${"\n".repeat(250_000)}end`));
    expect(size.height).toBeLessThanOrEqual(PREVIEW_MAX.height);
    await look({ kind: "ascii", content: `top${"\n".repeat(250_000)}end` });
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it("refuses a SAUCE width that would need gigabytes", async () => {
    const sauce = new Uint8Array(128);
    sauce.set(new TextEncoder().encode("SAUCE00"));
    sauce.set([0xff, 0xff], 96);
    await expect(look(ansi(`art\x1a${String.fromCharCode(...sauce)}`))).rejects.toThrow("too wide");
  });
});
