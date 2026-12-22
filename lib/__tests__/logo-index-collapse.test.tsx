// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import LogoIndex from "@/components/release/LogoIndex";
import type { LogoSection } from "@/lib/logoSections";

it("collapses on a header click, remembers it, and still jumps when open", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // This Node shadows jsdom's storage with an unusable global, so give the
  // component a working in-memory one.
  const store = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    },
  });
  const section = { startLine: 0, inkTop: 0, inkBottom: 3 } as LogoSection;
  const onJump = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const mount = () => act(async () => {
    root.render(<LogoIndex entries={[{ label: "One", section }, { label: "Two", section }]} onJump={onJump} />);
  });
  await mount();

  const header = () => host.querySelector("h2 button") as HTMLButtonElement;
  const entries = () => host.querySelectorAll(".logo-index-entry");
  expect(entries()).toHaveLength(2);
  await act(async () => { entries()[0].dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  expect(onJump).toHaveBeenCalledWith(section);

  await act(async () => { header().click(); });
  expect(entries()).toHaveLength(0);
  expect(header().getAttribute("aria-expanded")).toBe("false");

  // A fresh mount reads the stored choice.
  await act(async () => { root.unmount(); });
  const again = createRoot(host);
  await act(async () => {
    again.render(<LogoIndex entries={[{ label: "One", section }]} onJump={onJump} />);
  });
  expect(host.querySelectorAll(".logo-index-entry")).toHaveLength(0);
  await act(async () => { again.unmount(); });
});
