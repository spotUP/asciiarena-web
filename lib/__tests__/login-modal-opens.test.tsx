// @vitest-environment jsdom
// Uses the Bootstrap file the site ships, so "opens" means it really opened.
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it } from "vitest";
import OpenLoginModal from "@/app/login/OpenLoginModal";

const source = readFileSync("assets/js/bootstrap5.bundle.min.js", "utf8");
const page = window as Window & { bootstrap?: unknown };
// Called with the window as `this`, the bundle sets the global like a <script>.
const loadBootstrap = () => {
  new Function("module", "exports", "define", source).call(window);
};

let root: Root;
const visitLogin = () => {
  document.body.innerHTML = '<div class="modal" id="login"><div class="modal-dialog"></div></div><div id="app"></div>';
  root = createRoot(document.getElementById("app")!);
  act(() => root.render(<OpenLoginModal />));
};
const isOpen = () => document.getElementById("login")!.style.display === "block";

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  delete page.bootstrap;
});
afterEach(() => act(() => root.unmount()));

it("opens the login popup when Bootstrap loads after the page is interactive", () => {
  visitLogin();
  expect(isOpen()).toBe(false);
  loadBootstrap();
  document.dispatchEvent(new Event("DOMContentLoaded"));
  expect(isOpen()).toBe(true);
});

it("opens the login popup on every visit once Bootstrap is loaded", () => {
  loadBootstrap();
  visitLogin();
  expect(isOpen()).toBe(true);
  act(() => root.unmount());
  visitLogin();
  expect(isOpen()).toBe(true);
});
