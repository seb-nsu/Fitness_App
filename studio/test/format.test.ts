import { describe, expect, it } from "vitest";
import { formatDuration, formatScore } from "../src/format.ts";
import { isSafeName } from "../src/folder.ts";

describe("format", () => {
  it("formats durations", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3725)).toBe("1:02:05");
  });

  it("formats scores", () => {
    expect(formatScore(undefined)).toBe("–");
    expect(formatScore({})).toBe("–");
    expect(formatScore({ rounds: 5, reps: 12 })).toBe("5 Runden + 12 Wdh.");
    expect(formatScore({ timeSec: 754 })).toBe("12:34");
    expect(formatScore({ text: "Rx" })).toBe("Rx");
  });
});

describe("isSafeName", () => {
  it("allows normal file names", () => {
    expect(isSafeName("fitcore-ergebnis-2026-12-15-3f1c2a9e.json")).toBe(true);
    expect(isSafeName("Ergebnis (1).json")).toBe(true);
  });
  it.each(["", ".", "..", "a/b.json", "a\\b.json", "c:x.json", "a.json.", "a?.json", "x\u0000.json"])("rejects %j", (name) => {
    expect(isSafeName(name)).toBe(false);
  });
});
