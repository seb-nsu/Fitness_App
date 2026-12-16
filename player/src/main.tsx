import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    // First install takes control silently; later changes mean a new version is active.
    if (hadController) window.dispatchEvent(new Event("fitcore:sw-updated"));
  });
  void navigator.serviceWorker.register(swUrl(), { scope: "./" });
}

type TrustedTypesWindow = Window & {
  trustedTypes?: { createPolicy: (name: string, rules: { createScriptURL: (url: string) => string }) => { createScriptURL: (url: string) => string } };
};

/** The CSP enforces Trusted Types; the only script URL the player ever creates is its service worker. */
function swUrl(): string {
  const tt = (window as TrustedTypesWindow).trustedTypes;
  if (!tt) return "./sw.js";
  const policy = tt.createPolicy("fitcore-sw", {
    createScriptURL: (url) => {
      if (url !== "./sw.js") throw new TypeError(`Script-URL nicht erlaubt: ${url}`);
      return url;
    },
  });
  return policy.createScriptURL("./sw.js");
}
