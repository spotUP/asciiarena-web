// The picture Discord and friends show for a /paste link: the top of the art,
// drawn on the server by the same AnsiLove.js the browser uses. Server only.
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import sharp from "sharp";
import { measureAsciiText } from "@/lib/ansiDims";
import { ANSI_FONT_MAP } from "@/lib/ansilove";
import { encodeCp437 } from "@/lib/cp437";
import { pasteBytes, PREVIEW_SIZE, type PasteArt } from "@/lib/paste";

const MAX_COLS = 320;
/** Runs on the request thread, so hostile art must not hold it. */
const RENDER_TIMEOUT_MS = 1000;

interface Job {
  bytes: Uint8Array;
  options: Record<string, unknown>;
}
interface Pixels {
  width: number;
  height: number;
  rgbaData: Uint8Array;
}

let context: vm.Context | null = null;

function drawArt(job: Job): Pixels {
  if (!context) {
    // WorkerLocation selects AnsiLove's worker mode: raw pixels, no DOM.
    const fresh = vm.createContext({ self: { WorkerLocation: true }, job: null });
    vm.runInContext(readFileSync(path.join(process.cwd(), "assets/js/ansilove.js"), "latin1"), fresh);
    context = fresh;
  }
  context.job = job;
  try {
    return vm.runInContext(
      `(function () {
        var sauce = AnsiLove.sauceBytes(job.bytes), out;
        if (sauce && sauce.tInfo1 > ${MAX_COLS}) throw new Error("too wide");
        AnsiLove.renderBytes(job.bytes, function (pixels) { out = pixels; }, job.options);
        return out;
      }())`,
      context,
      { timeout: RENDER_TIMEOUT_MS },
    ) as Pixels;
  } finally {
    context.job = null;
  }
}

/** Rows that fill the card at this width, for the lowest font (8 pixels). */
function previewRows(columns: number): number {
  return Math.ceil((Math.max(columns, 80) * PREVIEW_SIZE.height) / PREVIEW_SIZE.width);
}

/** Plain text as a grid of character and colour pairs: any width, no wrapping. */
function asciiJob(content: string, font: string | null): Job {
  // Without an Amiga font, box drawing needs the PC character set.
  const pc = !font && /[^\x00-\xff]/.test(content);
  const text = content.replace(/^(?:[^\S\n]*\n)+/, "").replace(/\t/g, " ".repeat(8));
  const columns = Math.min(Math.max(measureAsciiText(text).cols, 1), MAX_COLS);
  const lines = text.split("\n", previewRows(columns));
  const bytes = new Uint8Array(columns * lines.length * 2);
  lines.forEach((line, y) => {
    for (let x = 0; x < columns; x++) {
      const code = pc ? encodeCp437(line[x] ?? " ")[0] : (line.charCodeAt(x) || 0x20);
      const at = (y * columns + x) * 2;
      bytes[at] = code < 0x20 ? 0x20 : code > 0xff ? 0x3f : code;
      bytes[at + 1] = 7;
    }
  });
  const preset = pc ? "80x25" : (ANSI_FONT_MAP[font ?? ""] ?? "topaz+");
  return { bytes, options: { filetype: "bin", font: preset, columns, imagedata: 1 } };
}

function ansiJob(art: PasteArt, font: string | null): Job {
  return {
    bytes: pasteBytes(art),
    options: {
      filetype: "ans",
      font: ANSI_FONT_MAP[font ?? ""] ?? "80x25",
      icecolors: 1,
      imagedata: 1,
      maxRows: previewRows(MAX_COLS),
    },
  };
}

/** PNG of the top of the art on black. Throws when the art cannot be drawn. */
export async function renderPastePreview(art: PasteArt, font: string | null): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height, rgbaData } = drawArt(
    art.kind === "ascii" ? asciiJob(art.content, font) : ansiJob(art, font),
  );
  const shown = Math.min(height, Math.round((Math.max(width, 640) * PREVIEW_SIZE.height) / PREVIEW_SIZE.width));
  if (shown === 0) throw new Error("nothing to draw");

  // Whole steps keep the pixels square; only wide art is scaled down smoothly.
  const fit = Math.min(PREVIEW_SIZE.width / width, PREVIEW_SIZE.height / shown);
  const scale = fit >= 1 ? Math.min(Math.floor(fit), 4) : fit;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(shown * scale));
  const left = Math.floor((PREVIEW_SIZE.width - w) / 2);
  const top = Math.floor((PREVIEW_SIZE.height - h) / 2);
  // A copy: sharp does not accept an array made inside the vm context.
  const pixels = new Uint8Array(rgbaData.subarray(0, width * shown * 4));
  const png = await sharp(pixels, { raw: { width, height: shown, channels: 4 } })
    .resize(w, h, { fit: "fill", kernel: scale >= 1 ? "nearest" : "lanczos3" })
    .extend({
      left,
      top,
      right: PREVIEW_SIZE.width - w - left,
      bottom: PREVIEW_SIZE.height - h - top,
      background: "#000",
    })
    .png()
    .toBuffer();
  return new Uint8Array(png);
}
