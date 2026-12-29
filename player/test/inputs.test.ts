import { describe, expect, it } from "vitest";
import { inputError, numberOrUndefined, parseTime } from "../src/inputs.ts";

describe("Eingaben im Training", () => {
  it("leer ist immer erlaubt", () => {
    for (const kind of ["kg", "reps", "whole", "time"] as const) expect(inputError(kind, "  ")).toBeNull();
  });
  it("meldet genau das, was sonst still verloren ginge", () => {
    expect(inputError("kg", "12,5")).toBeNull();
    expect(inputError("kg", "12kg")).toMatch(/Zahl/);
    expect(inputError("reps", "8")).toBeNull();
    expect(inputError("reps", "8,5")).toMatch(/ganze/);
    expect(inputError("reps", "1001")).toMatch(/1000/);
    expect(inputError("time", "12:34")).toBeNull();
    for (const t of ["12.3", "12:60", "12"]) expect(inputError("time", t)).toMatch(/12:34/);
  });
  it("liest Komma und Minuten", () => {
    expect(numberOrUndefined("12,5")).toBe(12.5);
    expect(parseTime("2:05")).toBe(125);
  });
});
