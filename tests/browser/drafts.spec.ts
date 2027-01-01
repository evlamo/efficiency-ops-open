/* Leaving a half typed form, on purpose or with a swipe, and coming back to it. */
import { expect, type Page, test } from "@playwright/test";
import { DEMO, type Running, startDemo, watch } from "./running.ts";

let demo: Running;
test.beforeAll(async () => {
  demo = await startDemo();
});
test.afterAll(() => demo?.stop());

const main = (page: Page) => page.getByRole("main");
const nameOf = (page: Page) => main(page).getByLabel(/^Name/);
const notesOf = (page: Page) => main(page).getByLabel(/^Notes/);
const menu = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("link", { name, exact: true }).click();
const REMINDER = "This is not saved yet";

/** Opens the form from the list, as a person would, so that Back has somewhere to go. */
async function typeCustomer(page: Page): Promise<void> {
  await page.goto(`${DEMO}#/customers`);
  await main(page).getByRole("link", { name: "Add a customer" }).click();
  await nameOf(page).fill("Harbor Bakery");
  await notesOf(page).fill("Ring twice, the dog is friendly.");
}

test("Back, Forward and a menu link keep a half typed form, and say it is not saved", async ({
  page,
}) => {
  const watched = watch(page);
  await typeCustomer(page);
  await expect(main(page)).not.toContainText(REMINDER);
  await page.goBack();
  await expect(main(page).getByRole("heading", { name: "Customers", level: 1 })).toBeVisible();
  await page.goForward();
  await expect(nameOf(page)).toHaveValue("Harbor Bakery");
  await expect(main(page)).toContainText(REMINDER);
  await watched.check();
  await menu(page, "Jobs");
  await expect(main(page).getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
  await page.goto(`${DEMO}#/customers/new`);
  await expect(notesOf(page)).toHaveValue("Ring twice, the dog is friendly.");
  // Another form with the same fields is another address.
  await page.goto(`${DEMO}#/customers/garcia/edit`);
  await expect(notesOf(page)).not.toHaveValue(/Ring twice/);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${DEMO}#/customers/new`);
    await expect(main(page)).toContainText(REMINDER);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("a form that was saved, canceled or cleared does not come back", async ({ page }) => {
  await typeCustomer(page);
  await page.goBack();
  await page.goForward();
  await main(page).getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Harbor Bakery" })).toBeVisible();
  await page.goto(`${DEMO}#/customers/new`);
  await expect(nameOf(page)).toHaveValue("");

  await typeCustomer(page);
  await main(page).getByRole("link", { name: "Cancel" }).click();
  await expect(main(page).getByRole("heading", { name: "Customers", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(nameOf(page)).toHaveValue("");

  await typeCustomer(page);
  await menu(page, "Jobs");
  await expect(main(page).getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
  await page.goBack();
  await main(page).getByRole("button", { name: "Clear what I typed" }).click();
  await expect(nameOf(page)).toHaveValue("");
  await expect(main(page)).not.toContainText(REMINDER);
  await menu(page, "Jobs");
  await expect(main(page).getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
  await page.goBack();
  await expect(nameOf(page)).toHaveValue("");
});

test("what is typed in a dialog survives Escape, and not its Cancel button", async ({ page }) => {
  await page.goto(`${DEMO}#/jobs/new`);
  const open = () => page.getByRole("button", { name: "Add a customer" }).click();
  const inDialog = page.getByRole("dialog").getByLabel(/^Name/);
  await open();
  await inDialog.fill("Harbor Bakery");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await open();
  await expect(inDialog).toHaveValue("Harbor Bakery");
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await open();
  await expect(inDialog).toHaveValue("");
});

test("the parts of a half finished list come back too", async ({ page }) => {
  await page.goto(`${DEMO}#/inventory`);
  await page.goto(`${DEMO}#/inventory/use`);
  const howMany = main(page).getByLabel(/^How many/);
  await howMany.fill("7");
  await page.goBack();
  await expect(howMany).toBeHidden();
  await page.goForward();
  await expect(howMany).toHaveValue("7");
  await expect(main(page)).toContainText(REMINDER);
  await main(page).getByRole("link", { name: "Cancel" }).click();
  await expect(howMany).toBeHidden();
  await page.goto(`${DEMO}#/inventory/use`);
  await expect(howMany).toHaveValue("1");
});

test("another person on the same tab never sees it, and neither does the first one after", async ({
  page,
}) => {
  await typeCustomer(page);
  for (const person of ["dana", "rosa"]) {
    await page.getByLabel("View as").selectOption(person);
    await expect(nameOf(page)).toBeHidden();
    await page.goto(`${DEMO}#/customers/new`);
    await expect(nameOf(page)).toHaveValue("");
  }
});

test("a form opened before the next person is there starts empty too", async ({ page }) => {
  await typeCustomer(page);
  // Holds up the change of person, as a busy computer does.
  await page.evaluate(
    () =>
      new Promise<void>((isHeld) => {
        navigator.locks.request("demo-company", () => {
          isHeld();
          return new Promise<void>((letGo) => {
            window.addEventListener("let-go", () => letGo(), { once: true });
          });
        });
      }),
  );
  await page.getByLabel("View as").selectOption("dana");
  await expect(nameOf(page)).toBeHidden();
  await page.goto(`${DEMO}#/customers/new`);
  await expect(nameOf(page)).toHaveValue("");
  await page.evaluate(() => window.dispatchEvent(new Event("let-go")));
  await expect(page.getByLabel("View as")).toHaveValue("dana");
  await expect(nameOf(page)).toHaveValue("");
});

test("closing or reloading warns only while something typed is not saved", async ({ page }) => {
  const asked: string[] = [];
  page.on("dialog", async (dialog) => {
    asked.push(dialog.type());
    await dialog.accept();
  });
  await page.goto(`${DEMO}#/customers/new`);
  await page.reload();
  expect(asked).toEqual([]);
  await nameOf(page).click();
  await nameOf(page).pressSequentially("Harbor Bakery");
  await page.reload();
  expect(asked).toEqual(["beforeunload"]);
  await expect(nameOf(page)).toHaveValue("");

  // It is still not saved after leaving the form.
  await nameOf(page).click();
  await nameOf(page).pressSequentially("Harbor Bakery");
  await menu(page, "Jobs");
  await expect(nameOf(page)).toBeHidden();
  await page.reload();
  expect(asked).toHaveLength(2);

  await page.goto(`${DEMO}#/customers/new`);
  await nameOf(page).click();
  await nameOf(page).pressSequentially("Harbor Bakery");
  await main(page).getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(main(page).getByRole("heading", { name: "Harbor Bakery" })).toBeVisible();
  await page.reload();
  expect(asked).toHaveLength(2);
});
