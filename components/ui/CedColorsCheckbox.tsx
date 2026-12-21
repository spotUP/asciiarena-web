"use client";

// CygnusEd on a stock Workbench screen: black text on light grey.
const CED_FG = "#000000";
const CED_BG = "#aaaaaa";

interface CedColorsCheckboxProps {
  id: string;
  fg: string;
  bg: string;
  onChange: (fg: string, bg: string) => void;
}

/** Preset for a colly's text and background colours; off clears both. */
export default function CedColorsCheckbox({ id, fg, bg, onChange }: CedColorsCheckboxProps) {
  return (
    <div className="form-check form-switch amb-1">
      <input
        type="checkbox" className="form-check-input" id={id}
        checked={fg === CED_FG && bg === CED_BG}
        onChange={e => (e.target.checked ? onChange(CED_FG, CED_BG) : onChange("", ""))}
      />
      <label className="form-check-label" htmlFor={id}>Use CED colors</label>
    </div>
  );
}
