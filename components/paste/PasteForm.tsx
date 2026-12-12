"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPaste } from "@/app/actions/paste";
import PasteArtView from "@/components/paste/PasteArtView";
import DosSelect from "@/components/ui/DosSelect";
import { useToast } from "@/components/ui/ToastProvider";
import { FONTS } from "@/lib/ansilove";
import { artFromBytes, artFromText, MAX_PASTE_BYTES, MAX_PASTE_TITLE, pasteProblem, type PasteArt } from "@/lib/paste";
import { actionErrorMessage } from "@/lib/staleDeployment";

const LABEL = {
  display: "block",
  marginBottom: "8px",
  fontFamily: "TopazPlus_a1200, monospace",
  fontSize: "16px",
  lineHeight: "16px",
} as const;

const FONT_OPTIONS = [{ value: "", label: "Automatic" }, ...FONTS];

export default function PasteForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  /** An ANSI file: its bytes cannot survive a round trip through a textarea. */
  const [file, setFile] = useState<{ name: string; art: PasteArt } | null>(null);
  const [font, setFont] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewText, setPreviewText] = useState("");

  // Every ANSI render is cached as a PNG, so do not draw one per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setPreviewText(text), 300);
    return () => clearTimeout(t);
  }, [text]);
  const preview = file?.art ?? artFromText(previewText, font !== "");

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_PASTE_BYTES) {
      toast("[!] The file is too big. The limit is 256 KB.", "danger");
      return;
    }
    const art = artFromBytes(new Uint8Array(await f.arrayBuffer()));
    if (!art) {
      toast("[!] That does not look like ASCII or ANSI art.", "danger");
      return;
    }
    if (art.kind === "ansi") {
      setFile({ name: f.name, art });
    } else {
      setFile(null);
      setText(art.content);
    }
    setTitle(t => t || f.name.slice(0, MAX_PASTE_TITLE));
  };

  const submit = async () => {
    if (busy) return;
    const art = file?.art ?? artFromText(text, font !== "");
    const problem = pasteProblem(art);
    if (problem) {
      toast(`[!] ${problem}`, "danger");
      return;
    }
    setBusy(true);
    try {
      const r = await createPaste(title, font || null, art);
      if (r.success && r.slug) {
        router.push(`/paste/${r.slug}`);
      } else {
        toast(`[!] ${r.error ?? "Could not save the paste. Try again."}`, "danger");
      }
    } catch (err) {
      console.error("[PasteForm] saving threw", err);
      toast(`[!] ${actionErrorMessage(err, "Could not save the paste. Try again.")}`, "danger");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="container-fluid bg-secondary ap-1"
        style={{ marginBottom: "16px" }}
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          // Dropped text is left to the textarea.
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          void loadFile(e.dataTransfer.files[0]);
        }}
      >
        <label className="lightgrey" style={LABEL} htmlFor="paste-title">
          Title
        </label>
        <input
          id="paste-title"
          className="form-control"
          type="text"
          maxLength={MAX_PASTE_TITLE}
          value={title}
          onChange={e => setTitle(e.target.value)}
          autoComplete="off"
        />

        <label className="lightgrey" style={{ ...LABEL, marginTop: "16px" }} htmlFor="paste-art">
          Paste your ASCII or ANSI here, or drop a file
        </label>
        {file ? (
          <div className="d-flex" style={{ gap: "16px", alignItems: "center" }}>
            <span className="yellow">Loaded: {file.name}</span>
            <button type="button" className="btn-secondary" onClick={() => setFile(null)}>
              REMOVE
            </button>
          </div>
        ) : (
          <textarea
            id="paste-art"
            className="form-control"
            rows={16}
            wrap="off"
            spellCheck={false}
            value={text}
            onChange={e => setText(e.target.value)}
            style={{ resize: "vertical", whiteSpace: "pre", overflow: "auto" }}
          />
        )}

        <div className="d-flex" style={{ gap: "16px", marginTop: "16px", alignItems: "center", flexWrap: "wrap" }}>
          <input
            type="file"
            aria-label="Art file"
            className="lightgrey"
            onChange={e => {
              void loadFile(e.target.files?.[0]);
              // So that the same file can be picked again after REMOVE.
              e.target.value = "";
            }}
          />
          <span className="lightgrey">Font</span>
          <DosSelect padded width={240} value={font} options={FONT_OPTIONS} onChange={setFont} />
          <input type="button" className="btn-big" value="CREATE LINK" onClick={submit} disabled={busy} />
        </div>
      </div>

      {preview.content.trim() !== "" && (
        <div style={{ marginBottom: "16px" }}>
          <div className="header bg-header ap-1">PREVIEW</div>
          <PasteArtView art={preview} font={font || null} />
        </div>
      )}
    </>
  );
}
