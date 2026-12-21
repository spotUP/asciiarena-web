import { useSyncExternalStore } from "react";

// Which CRT shader draws the overlay, and how strong each part of it is. On/off
// stays in users.crt_effect; the rest is per browser, so it needs no DB change.

export const CRT_STYLES = [
  { value: "crtfilter", label: "CRTFilter" },
  { value: "serenity", label: "Serenity" },
  { value: "edgeless", label: "Edgeless" },
] as const;

export type CrtStyle = (typeof CRT_STYLES)[number]["value"];

/** One slider. Values are percent of light removed; `key` is also the shader uniform `u_<key>`. */
export interface CrtParam {
  key: "lines" | "variation" | "band" | "edge";
  label: string;
  initial: number;
  max: number;
}

export type CrtValues = Partial<Record<CrtParam["key"], number>>;

// The rolling band moves over the whole screen several times a second. Its
// maximum stays below the 10% light change that can trigger seizures (WCAG 2.3.1).
export const CRT_PARAMS: Record<CrtStyle, readonly CrtParam[]> = {
  crtfilter: [
    { key: "lines", label: "Scanlines", initial: 48, max: 100 },
    { key: "band", label: "Rolling band", initial: 0, max: 8 },
  ],
  serenity: [
    { key: "lines", label: "Scanlines", initial: 15, max: 100 },
    { key: "variation", label: "Line variation", initial: 10, max: 100 },
    { key: "edge", label: "Edge shading", initial: 30, max: 100 },
  ],
  edgeless: [
    { key: "lines", label: "Scanlines", initial: 50, max: 100 },
    { key: "edge", label: "Edge shading", initial: 15, max: 100 },
  ],
};

const STORAGE_KEY = "asciiarena.crt-style";
const VALUES_KEY = "asciiarena.crt-values";
const DEFAULT_STYLE: CrtStyle = "edgeless";
const listeners = new Set<() => void>();
// Holds the choice for this page load when storage is unavailable.
let chosen: string | null = null;
let chosenValues: string | null = null;

function read(): CrtStyle {
  let stored = chosen;
  try { stored = window.localStorage.getItem(STORAGE_KEY) ?? chosen; } catch { /* storage disabled */ }
  return CRT_STYLES.find(s => s.value === stored)?.value ?? DEFAULT_STYLE;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function setCrtStyle(style: string) {
  chosen = style;
  try { window.localStorage.setItem(STORAGE_KEY, style); } catch { /* storage disabled */ }
  listeners.forEach(l => l());
}

export function useCrtStyle(): CrtStyle {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_STYLE);
}

// The raw text is the store snapshot: a string compares equal between reads.
function readValues(): string {
  let stored = chosenValues;
  try { stored = window.localStorage.getItem(VALUES_KEY) ?? chosenValues; } catch { /* storage disabled */ }
  return stored ?? "{}";
}

function parseValues(raw: string): Partial<Record<CrtStyle, CrtValues>> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function valuesFor(raw: string, style: CrtStyle): CrtValues {
  const stored = parseValues(raw)[style];
  return Object.fromEntries(CRT_PARAMS[style].map(({ key, initial, max }) => {
    const value = stored?.[key];
    return [key, typeof value === "number" ? Math.min(max, Math.max(0, value)) : initial];
  }));
}

/** Pass null to go back to the initial values of that style. */
export function setCrtValues(style: CrtStyle, values: CrtValues | null) {
  const all = parseValues(readValues());
  if (values) all[style] = { ...all[style], ...values };
  else delete all[style];
  chosenValues = JSON.stringify(all);
  try { window.localStorage.setItem(VALUES_KEY, chosenValues); } catch { /* storage disabled */ }
  listeners.forEach(l => l());
}

export function useCrtValues(style: CrtStyle): CrtValues {
  return valuesFor(useSyncExternalStore(subscribe, readValues, () => "{}"), style);
}

/**
 * How much to brighten the page so scanlines of this strength keep its average light.
 * Averages the same rows the shader draws: one 2 CSS px cycle is 2 * pixelRatio screen
 * rows. 2.2 is the screen's gamma. White cannot get brighter, so it still dims.
 */
export function scanlineGain(lines: number, pixelRatio: number): number {
  const rows = Math.max(2, Math.round(2 * pixelRatio));
  let light = 0;
  for (let row = 0; row < rows; row++) {
    const lit = Math.sin(((row + 0.5) / rows) * 2 * Math.PI) * 0.5 + 0.5;
    light += (1 - (lines / 100) * (1 - lit)) ** 2.2 / rows;
  }
  return light ** (-1 / 2.2);
}
