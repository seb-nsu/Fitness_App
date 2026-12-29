import { describe, expect, it } from "vitest";
import { defaultSettings, settingsFileSchema } from "@fitcore/shared/settings";
import { numberError, stillWrong } from "../src/errors.ts";

describe("Formularfehler", () => {
  it("neue Fehler warten auf das Verlassen des Feldes, behobene verschwinden sofort", () => {
    expect(stillWrong([], ["Name fehlt"])).toEqual([]);
    expect(stillWrong(["Name fehlt", "Dauer fehlt"], ["Dauer fehlt", "Block leer"])).toEqual(["Dauer fehlt"]);
  });
  it("Zahlen mit Grenzen", () => {
    expect(numberError(8, 6, 12)).toBeNull();
    expect(numberError(NaN, 6, 12)).toBe("Bitte eine Zahl von 6 bis 12 eingeben");
    expect(numberError(99, 6, 12)).toBe("Erlaubt sind 6 bis 12");
    expect(numberError(7.5, 6, 12)).toMatch(/ganze/);
  });
  it("Meldungen der Schema-Prüfung sind deutsch", () => {
    const s = defaultSettings();
    s.generator.packageSize = 99;
    expect(settingsFileSchema.safeParse(s).error?.issues[0]?.message).toMatch(/Zu groß/);
  });
});
