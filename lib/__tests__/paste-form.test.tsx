// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { createPaste, push, toast } = vi.hoisted(() => ({ createPaste: vi.fn(), push: vi.fn(), toast: vi.fn() }));
vi.mock("@/app/actions/paste", () => ({ createPaste }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/ui/ToastProvider", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/components/forum/AnsiPost", () => ({ default: () => null }));

import PasteForm from "@/components/paste/PasteForm";

let box: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  createPaste.mockResolvedValue({ success: true, slug: "0123456789abcdef" });
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  act(() => root.render(<PasteForm />));
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
});

const submit = () => act(async () => box.querySelector<HTMLInputElement>("input.btn-big")!.click());

it("sends pasted art and opens its link", async () => {
  const area = box.querySelector("textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, "  /\\_/\\  ");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await submit();
  expect(createPaste).toHaveBeenCalledWith("", null, { kind: "ascii", content: "  /\\_/\\  " });
  expect(push).toHaveBeenCalledWith("/paste/0123456789abcdef");
});

it("sends an ANSI file as its exact bytes", async () => {
  const input = box.querySelector<HTMLInputElement>('input[type="file"]')!;
  const bytes = new TextEncoder().encode("\x1b[31mart");
  const file = { name: "art.ans", size: bytes.length, arrayBuffer: async () => bytes.buffer };
  Object.defineProperty(input, "files", { value: [file] });
  await act(async () => void input.dispatchEvent(new Event("change", { bubbles: true })));
  expect(box.textContent).toContain("Loaded: art.ans");
  await submit();
  expect(createPaste).toHaveBeenCalledWith("art.ans", null, { kind: "ansi", content: btoa("\x1b[31mart") });
});

it("refuses an empty paste without calling the server", async () => {
  await submit();
  expect(createPaste).not.toHaveBeenCalled();
  expect(toast).toHaveBeenCalledWith("[!] Paste some art first.", "danger");
});
