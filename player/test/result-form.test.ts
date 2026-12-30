import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Package } from "@fitcore/shared";
import { ResultForm } from "../src/Session.tsx";
import type { Session } from "../src/storage.ts";

const pkg: Package = JSON.parse(readFileSync(new URL("../../examples/paket-arbeit.json", import.meta.url), "utf8"));
const workout = pkg.w.find((w) => w.b.some((b) => b.t === "metcon" && b.fmt === "amrap" && b.x.some((x) => x.kg !== undefined)))!;
const block = workout.b.findIndex((b) => b.t === "metcon" && b.x.some((x) => x.kg !== undefined));
const item = workout.b[block]!.x.findIndex((x) => x.kg !== undefined);
const session: Session = { packageId: pkg.id, workoutId: workout.id, started: "2026-12-16T10:00:00Z", swaps: {}, timers: {}, rounds: 4 };
const nothing = () => {};
const html = (s: Session) => renderToStaticMarkup(createElement(ResultForm, { pkg, workout, session: s, now: 0, onForm: nothing, onBack: nothing, onSaved: nothing }));

// The form is built anew after "Zurück zum Training" and after a reload.
describe("Ergebnisformular", () => {
  it("zeigt die schon gemachten Eingaben wieder", () => {
    const out = html({ ...session, form: { reps: "11", rpe: 9, note: "Lief gut", complaintArea: "Knie links", complaintNote: "beim Aufstehen", kg: { [`${block}.${item}`]: "17,5" } } });
    for (const text of ["11", "9", "Knie links", "beim Aufstehen", "17,5"]) expect(out).toContain(`value="${text}"`);
    expect(out).toContain("Lief gut</textarea>");
  });

  it("übernimmt unberührte Felder weiter aus dem Training", () => {
    expect(html({ ...session, form: { note: "x" } })).toContain('value="4"');
    expect(html({ ...session, rounds: 6, form: { note: "x" } })).toContain('value="6"');
  });
});
