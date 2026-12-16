import { describe, expect, it } from "vitest";
import { MAX_QR_VERSION, planQr } from "../src/qr.ts";

describe("QR-Code für den Paket-Link", () => {
  it("kurzer Link passt", () => {
    const plan = planQr(`https://seb-nsu.github.io/Fitness_App/#p=${"A".repeat(300)}`);
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.modules.length).toBe(plan.size * plan.size);
  });
  it("langer Link: nur Link, mit Begründung", () => {
    const plan = planQr(`https://seb-nsu.github.io/Fitness_App/#p=${"Ab1-_".repeat(500)}`);
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.version).toBeGreaterThan(MAX_QR_VERSION);
      expect(plan.reason).toMatch(/Link/);
    }
    expect(planQr("x".repeat(5000)).ok).toBe(false);
  });
});
