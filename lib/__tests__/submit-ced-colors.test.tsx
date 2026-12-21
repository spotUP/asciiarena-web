// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/components/music/SoundtrackPicker", () => ({ default: () => null }));
vi.mock("@/components/submit/CollyPreview", () => ({ default: () => null }));
vi.mock("@/components/ui/AnsiEditor/AnsiEditorPanel", () => ({ default: () => null }));

import SubmitClient from "@/app/submit/SubmitClient";

let box: HTMLDivElement;
let root: Root;
const fetchMock = vi.fn();

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  fetchMock.mockReset().mockResolvedValue({ status: 201, json: async () => ({ logos: [] }) });
  vi.stubGlobal("fetch", fetchMock);
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  act(() => root.render(<SubmitClient artistList={[]} crewList={[]} bbsList={[]} />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

const checkbox = () => box.querySelector<HTMLInputElement>("#collyCedColors")!;

async function upload(): Promise<FormData> {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [new File(["art"], "art.txt")] });
  const form = box.querySelector("form")!;
  await act(async () => void form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  const call = fetchMock.mock.calls.find(([url]) => url === "/api/collys")!;
  return (call[1] as { body: FormData }).body;
}

it("uploads black on light grey when Use CED colors is on", async () => {
  act(() => checkbox().click());
  expect(checkbox().checked).toBe(true);
  const body = await upload();
  expect(body.get("render_fg")).toBe("#000000");
  expect(body.get("render_bg")).toBe("#aaaaaa");
  expect(checkbox().checked).toBe(false);
});

it("uploads no colours after the checkbox is turned off again", async () => {
  act(() => checkbox().click());
  act(() => checkbox().click());
  const body = await upload();
  expect(body.has("render_fg")).toBe(false);
  expect(body.has("render_bg")).toBe(false);
});

it("does not submit the form when a colour is picked", () => {
  const form = box.querySelector("form")!;
  form.noValidate = true;
  const onSubmit = vi.fn();
  form.addEventListener("submit", onSubmit);
  const swatch = [...box.querySelectorAll("span")].find(s => s.textContent?.trim() === "text")!.querySelector("button")!;
  act(() => swatch.click());
  act(() => box.querySelector<HTMLButtonElement>('button[title="Grey"]')!.click());
  expect(onSubmit).not.toHaveBeenCalled();
});
