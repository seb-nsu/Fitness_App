import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { defaultSettings } from "@fitcore/shared/settings";
import { KeptView, adoptSaved } from "../src/drafts.tsx";

describe("Entwürfe", () => {
  const saved = defaultSettings();
  const draft = { ...saved, playerUrl: "https://beispiel.test/" };
  const state = { base: JSON.stringify(saved), draft };

  it("bleiben, wenn derselbe Stand noch einmal gelesen wird", () => {
    // defaultSettings() is a new object on every render while einstellungen.json does not exist yet.
    expect(adoptSaved(state, defaultSettings())).toBe(state);
  });

  it("weichen einem neuen gespeicherten Stand", () => {
    const next = { ...saved, playerUrl: "https://neu.test/" };
    expect(adoptSaved(state, next).draft).toBe(next);
  });
});

describe("Reiter", () => {
  const view = (active: boolean, visited: boolean) => renderToStaticMarkup(createElement(KeptView, { active, visited, children: createElement("input", { defaultValue: "Entwurf" }) }));

  it("bleiben nach dem Wechsel bestehen, nur ausgeblendet", () => {
    expect(view(true, true)).toBe('<div class="stack"><input value="Entwurf"/></div>');
    expect(view(false, true)).toBe('<div class="stack" hidden=""><input value="Entwurf"/></div>');
  });

  it("entstehen erst beim ersten Öffnen", () => {
    expect(view(false, false)).toBe("");
  });
});
