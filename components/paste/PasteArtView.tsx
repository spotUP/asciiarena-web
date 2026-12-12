"use client";

import AnsiPost from "@/components/forum/AnsiPost";
import AnsiLogo from "@/components/ui/AnsiLogo";
import { measureAnsi } from "@/lib/ansiDims";
import { ANSI_FONT_MAP } from "@/lib/ansilove";
import { pasteBytes, type PasteArt } from "@/lib/paste";

/** AnsiLove wraps at the width it is given. Without SAUCE the standard is 80. */
function ansiColumns(art: PasteArt): number {
  const dims = measureAnsi(pasteBytes(art));
  return dims.source === "sauce" ? dims.cols : 80;
}

export default function PasteArtView({ art, font }: { art: PasteArt; font: string | null }) {
  return (
    <div className="bg-black ap-1" style={{ overflow: "auto" }}>
      {art.kind === "ascii" ? (
        <pre
          className="lightgrey"
          style={{
            margin: 0,
            fontFamily: `${font ?? "TopazPlus_a1200"}, monospace`,
            fontSize: "16px",
            lineHeight: "16px",
            whiteSpace: "pre",
          }}
        >
          {art.content}
        </pre>
      ) : font ? (
        <AnsiLogo
          key={art.content}
          ansiB64={art.content}
          font={ANSI_FONT_MAP[font] ?? null}
          maxHeight={100000}
          columns={ansiColumns(art)}
        />
      ) : (
        <AnsiPost key={art.content} ansiB64={art.content} font={null} />
      )}
    </div>
  );
}
