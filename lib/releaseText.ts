export type ReleaseTextEncoding = "auto" | "cp437";

// Markers that some .TXT files embed to inline their file_id.diz content.
export const BEGIN_FILE_ID_DIZ = "@BEGIN_FILE_ID.DIZ";
export const END_FILE_ID_DIZ = "@END_FILE_ID.DIZ";

const CP437_HIGH_CODEPOINTS = [
  0x00c7, 0x00fc, 0x00e9, 0x00e2, 0x00e4, 0x00e0, 0x00e5, 0x00e7,
  0x00ea, 0x00eb, 0x00e8, 0x00ef, 0x00ee, 0x00ec, 0x00c4, 0x00c5,
  0x00c9, 0x00e6, 0x00c6, 0x00f4, 0x00f6, 0x00f2, 0x00fb, 0x00f9,
  0x00ff, 0x00d6, 0x00dc, 0x00a2, 0x00a3, 0x00a5, 0x20a7, 0x0192,
  0x00e1, 0x00ed, 0x00f3, 0x00fa, 0x00f1, 0x00d1, 0x00aa, 0x00ba,
  0x00bf, 0x2310, 0x00ac, 0x00bd, 0x00bc, 0x00a1, 0x00ab, 0x00bb,
  0x2591, 0x2592, 0x2593, 0x2502, 0x2524, 0x2561, 0x2562, 0x2556,
  0x2555, 0x2563, 0x2551, 0x2557, 0x255d, 0x255c, 0x255b, 0x2510,
  0x2514, 0x2534, 0x252c, 0x251c, 0x2500, 0x253c, 0x255e, 0x255f,
  0x255a, 0x2554, 0x2569, 0x2566, 0x2560, 0x2550, 0x256c, 0x2567,
  0x2568, 0x2564, 0x2565, 0x2559, 0x2558, 0x2552, 0x2553, 0x256b,
  0x256a, 0x2518, 0x250c, 0x2588, 0x2584, 0x258c, 0x2590, 0x2580,
  0x03b1, 0x00df, 0x0393, 0x03c0, 0x03a3, 0x03c3, 0x00b5, 0x03c4,
  0x03a6, 0x0398, 0x03a9, 0x03b4, 0x221e, 0x03c6, 0x03b5, 0x2229,
  0x2261, 0x00b1, 0x2265, 0x2264, 0x2320, 0x2321, 0x00f7, 0x2248,
  0x00b0, 0x2219, 0x00b7, 0x221a, 0x207f, 0x00b2, 0x25a0, 0x00a0,
];

export function decodeCp437Bytes(bytes: Uint8Array): string {
  return Array.from(bytes, byte => {
    if (byte < 0x80) return String.fromCharCode(byte);
    return String.fromCodePoint(CP437_HIGH_CODEPOINTS[byte - 0x80]);
  }).join("");
}

export interface FileIdDizResult {
  /** The text with the @BEGIN_FILE_ID.DIZ ... @END_FILE_ID.DIZ block removed. */
  content: string;
  /** The text between the markers, or null if no markers were found. */
  dizText: string | null;
}

/** Strip embedded file_id.diz markers and return the extracted content.
 *  Safe to call on HTML-escaped text — the markers contain no HTML special chars. */
/**
 * Trim the blank edges of an embedded diz block without touching the art.
 *
 * This was a plain `.trim()`, which also ate the leading SPACES of the first
 * line -- and in a diz those spaces are the art: they are what positions the
 * first line of a logo under the one below it. Every other line kept its
 * indentation, so a diz rendered with exactly one line shoved to the left
 * margin. Reported 2026-09-19: "I have the spacing correct before the diz tags
 * are removed but it still ignores the spacing on the first line."
 *
 * What is safe to remove is whole blank lines -- the break that ends the
 * @BEGIN tag's own line, and any empty lines before @END -- never the
 * indentation of a line that has something on it.
 */
function trimDizEdges(raw: string): string {
  // Leading: whole blank lines only. Stops at the first line with content, so
  // that line keeps every space in front of it.
  const withoutLeadingBlankLines = raw.replace(/^(?:[ \t]*\r?\n)+/, "");
  // Trailing: whitespace is invisible at the end, so all of it can go.
  return withoutLeadingBlankLines.replace(/\s+$/, "");
}

export function stripFileIdDiz(text: string): FileIdDizResult {
  const beginIdx = text.indexOf(BEGIN_FILE_ID_DIZ);
  const endIdx = text.indexOf(END_FILE_ID_DIZ);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    return { content: text, dizText: null };
  }
  const dizStart = beginIdx + BEGIN_FILE_ID_DIZ.length;
  const dizText = trimDizEdges(text.substring(dizStart, endIdx));
  let endMarkerEnd = endIdx + END_FILE_ID_DIZ.length;
  // eat any trailing CR/LF so the surrounding text doesn't get a phantom blank line
  if (text[endMarkerEnd] === "\r") endMarkerEnd++;
  if (text[endMarkerEnd] === "\n") endMarkerEnd++;
  return { content: text.substring(0, beginIdx) + text.substring(endMarkerEnd), dizText: dizText || null };
}

/** Decode bytes as Latin-1 (ISO-8859-1): every byte maps 1:1 to its codepoint.
 *  This is the Amiga / non-PC high range (e.g. 0xB4 ´, 0xF7 ÷). */
export function decodeLatin1Bytes(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

// CP437 shade/block glyphs: ░▒▓ (0xB0-0xB2) and █▄▌▐▀ (0xDB-0xDF). These are
// the unmistakable signature of PC/CP437 block art and essentially never appear
// in bulk in Amiga Latin-1 text (where they'd be °±² and ÛÜÝÞß). NOTE: 0xB4 (´)
// and other box-drawing bytes are deliberately excluded — they double as common
// Latin-1 punctuation/letters and would misclassify Amiga art (e.g. the
// `´and the odds?´` diz).
const CP437_BLOCK_BYTES = new Set([0xb0, 0xb1, 0xb2, 0xdb, 0xdc, 0xdd, 0xde, 0xdf]);

/** True when the bytes contain enough CP437 shade/block glyphs to be PC block
 *  art rather than Amiga Latin-1 / plain ASCII text. Used to disambiguate
 *  untyped ("auto") releases whose stored type doesn't reveal the charset.
 *
 *  Uses DENSITY, not a raw count: real CP437 art is dense with shade/block
 *  glyphs (typically 20-45%), whereas a large plain-ASCII art file can pick up
 *  a handful of incidental high bytes (e.g. m's-odds.txt: 33 in 155 KB, 0.02%)
 *  that a low absolute threshold would misread as block art. */
export function looksLikeCp437Art(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  let n = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (CP437_BLOCK_BYTES.has(bytes[i])) n++;
  }
  return n >= 6 && n >= bytes.length * 0.02;
}

/** True when the bytes look like renderable text / ASCII / ANSI / CP437 art
 *  rather than a binary blob (image, music module, executable, archive).
 *  Detection is by CONTENT, not filename: binary files contain NUL bytes and
 *  many non-text control characters; text art does not. Allows TAB/LF/VT/FF/CR
 *  and ESC (ANSI sequences). */
export function isRenderableArt(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  let ctrl = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0) return false; // a NUL byte means binary
    if (b < 0x20 && b !== 9 && b !== 10 && b !== 11 && b !== 12 && b !== 13 && b !== 27) ctrl++;
  }
  return ctrl <= bytes.length * 0.02;
}

/** Heuristic: an ANSI animation repositions the cursor over time to redraw —
 *  absolute positioning (ESC[r;cH/f), cursor-up (ESC[nA), save/restore
 *  (ESC[s / ESC[u) or full screen clears (ESC[2J) — unlike static art, which
 *  draws top-to-bottom. Many such sequences ⇒ play it with AnsiLove animate()
 *  instead of drawing the final (overlapping) frame statically. */
export function isAnsiAnimation(bytes: Uint8Array): boolean {
  let signals = 0;
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] !== 0x1b || bytes[i + 1] !== 0x5b) continue; // ESC[
    let j = i + 2;
    let params = "";
    while (j < bytes.length && ((bytes[j] >= 0x30 && bytes[j] <= 0x39) || bytes[j] === 0x3b)) {
      params += String.fromCharCode(bytes[j]);
      j++;
    }
    const fin = bytes[j];
    // A=up, H/f=absolute position, s=save, u=restore, J(param 2)=clear screen
    if (fin === 0x41 || fin === 0x48 || fin === 0x66 || fin === 0x73 || fin === 0x75 ||
        (fin === 0x4a && params === "2")) {
      if (++signals >= 8) return true;
    }
    i = j;
  }
  return false;
}

/** Characters real UTF-8 art and text use: printable Latin-1, plus the
 *  punctuation, symbol, box-drawing and block ranges. CP437 pairs misread as
 *  UTF-8 land almost entirely outside these (U+0080-9F, U+0100-07FF).
 *  shortcut: UTF-8 in other scripts (Cyrillic, Greek) still reads as CP437,
 *  widen this if such a colly turns up. */
function isArtChar(char: string): boolean {
  const code = char.codePointAt(0)!;
  return (code >= 0xa0 && code <= 0xff) || (code >= 0x2000 && code <= 0x2bff);
}

export function decodeReleaseText(bytes: Uint8Array, encoding: ReleaseTextEncoding): string {
  if (encoding === "cp437") return decodeCp437Bytes(bytes);

  try {
    const utf8 = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    // CP437 files with box-drawing / block chars (0xC0-0xDF) can form
    // accidental valid UTF-8: e.g. ╒═ (0xD5 0xCD) decodes as one Armenian
    // letter instead of two glyphs, shifting art left. Judge by WHICH
    // characters came out, not how many: genuine UTF-8 always spends 2+ bytes
    // per character, so a byte-to-character ratio rejects every real UTF-8 file.
    const highChars = [...utf8].filter(c => c.codePointAt(0)! >= 0x80);
    const highByteCount = bytes.reduce((c, b) => c + (b >= 0x80 ? 1 : 0), 0);
    // Only re-decode when there are enough high bytes to be confident
    // it's an art file, not a UTF-8 snippet like "café".
    if (highByteCount >= 16 && highChars.filter(isArtChar).length < highChars.length * 0.8) {
      return decodeCp437Bytes(bytes);
    }
    return utf8;
  } catch {
    // Not valid UTF-8. The stored type doesn't always reveal the charset, so
    // disambiguate by content: PC/CP437 block art is full of shade/block glyphs
    // (░▒▓█▄▀); decode it as CP437. Everything else is Amiga Latin-1 — decoding
    // that as CP437 turns ´/÷ into ┤/≈ and mangles the art (e.g. the m's-odds
    // file_id.diz). Explicitly-typed PC art took the "cp437" branch above.
    return looksLikeCp437Art(bytes) ? decodeCp437Bytes(bytes) : decodeLatin1Bytes(bytes);
  }
}

/** Undo an editor's UTF-8 save of Amiga art: one Latin-1 byte per character, as
 *  an Amiga reads it. Bytes come back untouched unless the whole file is valid
 *  UTF-8 AND every character fits printable Latin-1, so Latin-1, CP437, binary
 *  and Unicode box art are never rewritten. */
export function utf8ToLatin1(bytes: Uint8Array): Uint8Array {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return bytes;
  }
  if (/[\u0080-\u009f\u0100-\uffff]/.test(text)) return bytes;
  return Uint8Array.from(text, c => c.charCodeAt(0));
}

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function encodeReleaseText(bytes: Uint8Array, encoding: ReleaseTextEncoding): string {
  // Normalise DOS line endings — \r\n or standalone \r → \n.
  // Some browsers render \r inside <pre> as an extra blank line,
  // which creates visible gaps between rows of CP437 block art.
  const raw = decodeReleaseText(bytes, encoding)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    // Strip WHOLE ANSI CSI sequences (ESC[...X) first. Otherwise the next step
    // removes the lone ESC byte as a control char but leaves the "[37m" body
    // visible as literal text in ASCII collys that carry a few stray colour codes.
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    // Strip remaining control characters (except \t \n) that can confuse
    // HTML parsers or cause unexpected vertical spacing in <pre>.
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
  return escapeHtmlText(raw);
}

export function isCp437ReleaseType(type: string | null | undefined): boolean {
  const normalizedType = (type ?? "").trim().toUpperCase();
  return normalizedType === "CP437" || normalizedType === "PC" || normalizedType === "PC ASCII";
}

export function releaseTextEncoding(
  type: string | null | undefined,
  brokenComment: string | null | undefined,
): ReleaseTextEncoding {
  const normalizedComment = (brokenComment ?? "").toLowerCase();
  return isCp437ReleaseType(type) || normalizedComment.includes("pc charset")
    ? "cp437"
    : "auto";
}

// ANSI 8-color palette matching the site's retro aesthetic
const ANSI_FG_COLORS: Record<string, string> = {
  "undefined": "", // initial state
  "0":  "",        // reset
  "30": "#111111", // black
  "31": "#ff5555", // red
  "32": "#55ff55", // green
  "33": "#ffff55", // yellow
  "34": "#5555ff", // blue
  "35": "#ff55ff", // magenta
  "36": "#55ffff", // cyan
  "37": "#aaaaaa", // white/grey
};
const ANSI_BG_COLORS: Record<string, string> = {
  "undefined": "",
  "40": "#111111", // black bg
  "41": "#ff5555", // red bg
  "42": "#55ff55", // green bg
  "43": "#ffff55", // yellow bg
  "44": "#5555ff", // blue bg
  "45": "#ff55ff", // magenta bg
  "46": "#55ffff", // cyan bg
  "47": "#aaaaaa", // white/grey bg
};

/**
 * Convert ANSI SGR escape codes (ESC[...m) to HTML <span> elements.
 * Safe to call on already-HTML-escaped text — ESC, [, digits, and ;
 * are never HTML-escaped. Each color span auto-closes on the next code
 * or at end of input — no color leaking.
 */
export function convertAnsiCodes(html: string): string {
  if (html.indexOf("\x1b") === -1) return html;

  let open = false;
  let fg = "undefined";
  let bg = "undefined";
  const result = html.replace(
    /\x1b\[(\d+)m/g,
    (_match, code: string) => {
      if (code === "0") {
        fg = "undefined"; bg = "undefined";
        const close = open ? "</span>" : "";
        open = false;
        return close;
      }
      const fgColor = ANSI_FG_COLORS[code];
      const bgColor = ANSI_BG_COLORS[code];
      if (fgColor !== undefined) fg = code;
      if (bgColor !== undefined) bg = code;
      if (fgColor === undefined && bgColor === undefined) return ""; // unsupported, strip
      const close = open ? "</span>" : "";
      const fgc = ANSI_FG_COLORS[fg] || "inherit";
      const bgc = ANSI_BG_COLORS[bg] || "inherit";
      const style = `color:${fgc};background-color:${bgc};line-height:1`;
      open = true;
      return `${close}<span style="${style}">`;
    },
  );

  return open ? result + "</span>" : result;
}

/** Return true if the text contains ANSI escape codes (ESC[...m). */
export function hasAnsiCodes(text: string): boolean {
  return /\x1b\[\d+m/.test(text);
}

export function releaseViewerType(type: string | null | undefined): string {
  const normalizedType = (type ?? "ASCII").trim().toUpperCase();
  return isCp437ReleaseType(normalizedType) ? "ASCII" : normalizedType;
}