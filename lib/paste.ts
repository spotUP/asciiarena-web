// Turns whatever an artist pastes or drops into something /paste can store and
// draw. Pure (no DOM, no DB), unit-tested.
import { measureAsciiText } from "@/lib/ansiDims";
import { encodeCp437, hasAnsi, toBase64 } from "@/lib/cp437";
import { decodeReleaseText, isRenderableArt, looksLikeCp437Art } from "@/lib/releaseText";

/** Raw bytes. As base64 this stays below the 1 MB server action limit. */
export const MAX_PASTE_BYTES = 256 * 1024;
export const MAX_PASTE_TITLE = 120;
/** Link preview. Cards are 1.91:1; 1280 is 80 columns of 8 pixels, doubled. */
export const PREVIEW_SIZE = { width: 1280, height: 672 };

export interface PasteArt {
  kind: "ascii" | "ansi";
  /** Plain text for "ascii", base64 of the raw bytes for "ansi". */
  content: string;
}

export function pasteBytes(art: PasteArt): Uint8Array<ArrayBuffer> {
  return art.kind === "ansi"
    ? Uint8Array.from(atob(art.content), c => c.charCodeAt(0))
    : new TextEncoder().encode(art.content);
}

/**
 * Put back the escape character that copying art out of a terminal, a web page
 * or source code loses: "[0;1;36m" alone, or written as \e, \033, \x1b or the
 * CP437 glyph for byte 27. Only when a colour code is present, so "[2]" in
 * ordinary ASCII is left alone.
 */
export function restoreEscapes(text: string): string {
  if (text.includes("\x1b") || !/\[\d{1,3}(;\d{1,3})*m/.test(text)) return text;
  return text.replace(/(?:←|␛|\\e|\\033|\\x1b)?(\[(?:\d{1,3}(?:;\d{1,3})*)?[A-DHJKmsu])/g, "\x1b$1");
}

/** A line that fills the 80 columns wraps by itself; a break would add a blank row. */
function joinLines(text: string): string {
  return text
    .split("\n")
    .map(line => {
      const width = line
        .replace(/\x1b\[(\d*)C/g, (_, n: string) => " ".repeat(Math.min(Number(n) || 1, 80)))
        .replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").length;
      return width > 0 && width % 80 === 0 ? line : `${line}\r\n`;
    })
    .join("")
    .replace(/\r\n$/, "");
}

/** `amiga`: an Amiga font was picked. Its high half is Latin-1, not CP437. */
export function artFromText(raw: string, amiga: boolean): PasteArt {
  const text = restoreEscapes(raw.replace(/\r\n?/g, "\n"));
  // Block art without colours needs the PC bitmap font too: web fonts leave
  // seams between the blocks. The renderer wraps at 80, so wider stays text.
  const blocks = !amiga && /[─-▟]/.test(text) && measureAsciiText(text).cols <= 80;
  if (!hasAnsi(text) && !blocks) return { kind: "ascii", content: text };
  // The renderer reads a bare ESC[m as bold; terminals mean "reset" by it.
  const ansi = joinLines(text.replace(/\x1b\[m/g, "\x1b[0m"));
  const bytes = amiga
    ? Uint8Array.from(ansi, c => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 0x3f))
    : encodeCp437(ansi);
  return { kind: "ansi", content: toBase64(bytes) };
}

/** The art itself. A SAUCE record after Ctrl-Z may legally hold NUL bytes. */
function beforeSauce(bytes: Uint8Array): Uint8Array {
  const eof = bytes.indexOf(0x1a);
  return eof === -1 ? bytes : bytes.subarray(0, eof);
}

/** A file. ANSI keeps its exact bytes, SAUCE included. Null: not text art. */
export function artFromBytes(bytes: Uint8Array): PasteArt | null {
  const art = beforeSauce(bytes);
  if (!isRenderableArt(art)) return null;
  if (looksLikeCp437Art(art) || hasAnsi(new TextDecoder("latin1").decode(art))) {
    return { kind: "ansi", content: toBase64(bytes) };
  }
  return { kind: "ascii", content: decodeReleaseText(art, "auto").replace(/\r\n?/g, "\n") };
}

/** Why this cannot be pasted, or null. Runs in the form and on the server. */
export function pasteProblem(art: PasteArt): string | null {
  if (art.content.trim() === "") return "Paste some art first.";
  const bytes = pasteBytes(art);
  if (bytes.length > MAX_PASTE_BYTES) return "The art is too big. The limit is 256 KB.";
  if (!isRenderableArt(art.kind === "ansi" ? beforeSauce(bytes) : bytes)) {
    return "That does not look like ASCII or ANSI art.";
  }
  return null;
}
