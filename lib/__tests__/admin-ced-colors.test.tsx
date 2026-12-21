// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { params } = vi.hoisted(() => ({ params: new URLSearchParams("q=art.txt") }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params }));
vi.mock("@/components/ui/ContentLink", () => ({ default: () => null }));
vi.mock("@/components/music/SoundtrackPicker", () => ({ default: () => null }));
vi.mock("@/components/submit/CollyPreview", () => ({ default: () => null }));
vi.mock("@/components/release/Cp437DizPreview", () => ({ default: () => null }));

import CollysClient from "@/app/admin/collys/CollysClient";

let box: HTMLDivElement;
let root: Root;
const patches: Record<string, unknown>[] = [];

const colly = {
  id: 7, filename: "art.txt", name: "Art", year: 1995, month: 1, day: 1, type: "ASCII",
  file_id: null, artists: null, crews: null, broken: 0, broken_comment: null,
  render_font: null, render_fg: null, render_bg: null, soundtrack: null,
};

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  patches.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") patches.push(JSON.parse(String(init.body)));
    return { ok: true, status: 200, json: async () => (url.startsWith("/api/admin/collys?q=") ? [colly] : []) };
  }));
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(<CollysClient />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

const checkbox = () => box.querySelector<HTMLInputElement>("#adminCedColors")!;
const save = () => act(async () =>
  [...box.querySelectorAll<HTMLInputElement>('input[type="button"]')].find(b => b.value === "Save")!.click());

it("turns CED colors on and off for an existing colly", async () => {
  expect(checkbox().checked).toBe(false);
  act(() => checkbox().click());
  await save();
  expect(patches[0]).toMatchObject({ id: 7, render_fg: "#000000", render_bg: "#aaaaaa" });
  expect(checkbox().checked).toBe(true);

  act(() => checkbox().click());
  await save();
  expect(patches[1]).toMatchObject({ id: 7, render_fg: "", render_bg: "" });
  expect(checkbox().checked).toBe(false);
});
