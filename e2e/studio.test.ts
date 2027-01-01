import { expect, test, type Page } from "@playwright/test";
import { checkPage, details, firstItem, pkg, result, strength, watchErrors } from "./fixture.ts";

/** The folder dialog cannot be operated from a test: folders in the browser's private storage take its place. */
async function withFolders(page: Page) {
  await page.addInitScript(() => {
    Object.assign(window, {
      showDirectoryPicker: async ({ id }: { id: string }) => (await navigator.storage.getDirectory()).getDirectoryHandle(id, { create: true }),
    });
  });
}

const writeFiles = (page: Page, files: Record<string, unknown>) =>
  page.evaluate(async (list) => {
    for (const [path, data] of Object.entries(list)) {
      const parts = path.split("/");
      let dir = await navigator.storage.getDirectory();
      for (const name of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(name, { create: true });
      const out = await (await dir.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
      await out.write(JSON.stringify(data));
      await out.close();
    }
  }, files);

const open = (page: Page, tab: string) => page.getByRole("navigation").getByRole("button", { name: tab }).click();

test("alle Reiter ohne Datenordner", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  for (const tab of ["Training", "Paket", "Statistik", "Übungen", "Orte", "Einstellungen"]) {
    await open(page, tab);
    if (tab === "Übungen") await expect(page.getByText(/\d+ Treffer/)).toBeVisible();
    await checkPage(page, tab);
  }
  expect(errors).toEqual([]);
});

test("Ergebnis einlesen, neue Bestleistung, Muskelkarte und Muskel-Filter", async ({ page }) => {
  const errors = watchErrors(page);
  await withFolders(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Wählen", exact: true }).first().click();
  await page.getByRole("button", { name: "Als FITCORE-Datenordner einrichten" }).click();
  await page.getByRole("button", { name: "Wählen", exact: true }).click();
  await writeFiles(page, {
    [`fitcore-data/pakete/${pkg.id}.json`]: pkg,
    [`fitcore-data/pakete/details/${pkg.id}.json`]: details,
    "fitcore-inbox/alt.json": result(1, 5, 8),
    "fitcore-inbox/neu.json": result(2, 1, 10),
  });
  await page.getByRole("button", { name: "Jetzt einlesen" }).click();
  await expect(page.getByText("2 übernommen")).toBeVisible();
  await expect(page.getByText(/neue Bestleistung/i)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: `${firstItem.n}: ` }).first()).toContainText("(bisher");
  await checkPage(page, "Training mit Ergebnis");

  await open(page, "Statistik");
  await expect(page.getByRole("heading", { name: "Verlauf je Übung" })).toBeVisible();
  await expect(page.getByText(strength.name).first()).toBeVisible();
  await expect(page.getByRole("img", { name: /^Muskelkarte/ })).toBeVisible();
  await checkPage(page, "Statistik mit Daten");

  const muscle = page.locator("button.bar-label").first();
  const name = await muscle.innerText();
  await muscle.click();
  await expect(page.getByRole("combobox", { name: "Muskel" }).locator("option:checked")).toHaveText(name);
  await expect(page.getByText(/^[1-9]\d* Treffer/)).toBeVisible();

  await open(page, "Paket");
  await checkPage(page, "Paket mit Daten");
  expect(errors).toEqual([]);
});
