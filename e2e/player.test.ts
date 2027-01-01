import { expect, test } from "@playwright/test";
import { buildLink } from "../shared/src/index.ts";
import { checkPage, pkg, strength, watchErrors } from "./fixture.ts";

test("Start ohne Paket", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.getByRole("button").first()).toBeVisible();
  await checkPage(page, "Start");
  expect(errors).toEqual([]);
});

test("Paket öffnen, Kraft-Workout ansehen und starten", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto(await buildLink("http://localhost:4173/", pkg));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Testort");
  await checkPage(page, "Liste");
  await page.getByText(strength.name, { exact: true }).click();
  await expect(page.getByText("Aufwärmsätze")).toBeVisible();
  await checkPage(page, "Workout");
  await page.getByRole("button", { name: /start/i }).first().click();
  await expect(page.getByText(/Satz 1/).first()).toBeVisible();
  await checkPage(page, "Training");
  expect(errors).toEqual([]);
});
