"use client";

import { useEffect } from "react";

interface BootstrapGlobal {
  Modal: { getOrCreateInstance(element: Element): { show(): void } };
}

/** Opens the login popup on every visit to /login. */
export default function OpenLoginModal() {
  useEffect(() => {
    const open = () => {
      const { bootstrap } = window as Window & { bootstrap?: BootstrapGlobal };
      const login = document.getElementById("login");
      if (!bootstrap || !login) return false;
      bootstrap.Modal.getOrCreateInstance(login).show();
      return true;
    };
    if (open()) return;
    // React can be ready before the deferred Bootstrap file has run.
    // DOMContentLoaded always comes after deferred scripts.
    document.addEventListener("DOMContentLoaded", open, { once: true });
    return () => document.removeEventListener("DOMContentLoaded", open);
  }, []);
  return null;
}
