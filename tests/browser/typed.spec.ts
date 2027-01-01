/* What a person types in a form and what is saved from it: amounts and dates that look right but are not. */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEMO, type Running, startDemo, watch } from "./running.ts";

let demo: Running;
test.beforeAll(async () => {
  demo = await startDemo();
});
test.afterAll(() => demo?.stop());

const UNCLEAR = ["12,50", "0,5", "0,250", "0,250.00", "1.250,50"];
const POINT = "Use a point, like 12.50.";

/** The day here and now. The demo has the time zone of the browser. */
const today = (page: Page) => page.evaluate(() => new Date().toLocaleDateString("en-CA"));

/** Types each unclear number the way a person does, and expects every one to be refused. */
async function refusesUnclear(page: Page, field: Locator, save: Locator): Promise<void> {
  for (const typed of UNCLEAR) {
    await field.fill("");
    await field.pressSequentially(typed);
    await save.click();
    await expect(page.getByText(POINT), typed).toBeVisible();
    if (typed === "1.250,50") await expect(page.getByText(/1250\.50/)).toBeVisible();
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(typed);
    await expect(field).toHaveAttribute("aria-invalid", "true");
  }
}

test("an expense refuses a comma for the cents, and takes one for thousands", async ({ page }) => {
  const watched = watch(page);
  for (const [typed, saved] of [
    ["1,250", "$1,250.00"],
    ["1,250.50", "$1,250.50"],
  ] as const) {
    await page.goto(`${DEMO}#/expenses/new`);
    await page.getByLabel(/^What was it for/).fill("Wire nuts");
    await page.getByLabel(/^Date on the receipt/).fill(await today(page));
    const amount = page.getByLabel(/^Amount/);
    const add = page.getByRole("button", { name: "Add expense", exact: true });
    await refusesUnclear(page, amount, add);
    await watched.check();
    await amount.fill(typed);
    await add.click();
    await expect(page.getByRole("main").getByText(saved).first()).toBeVisible();
  }
});

test("hours refuse a comma, so half an hour never becomes five", async ({ page }) => {
  await page.goto(`${DEMO}#/time/new`);
  await page.getByLabel(/^Job/).selectOption({ index: 1 });
  const hours = page.getByLabel(/^Hours/);
  const log = page.getByRole("button", { name: "Log hours", exact: true });
  await refusesUnclear(page, hours, log);
  // Read as a thousand. That is only too much for one day.
  await hours.fill("1,250");
  await log.click();
  await expect(page.getByText("Must be at most 24.")).toBeVisible();
});

test("a parts count refuses a comma for a part, and takes one for thousands", async ({ page }) => {
  await page.goto(`${DEMO}#/inventory`);
  await page
    .getByRole("main")
    .getByRole("link", { name: /Half inch conduit/ })
    .first()
    .click();
  await page.getByRole("button", { name: /^Count/ }).click();
  const dialog = page.getByRole("dialog");
  const counted = dialog.getByLabel(/^Counted/);
  await dialog.getByLabel(/^Why is it different/).fill("Found more in the van");
  await refusesUnclear(page, counted, dialog.locator("button[type=submit]"));
  await counted.fill("1,250.50");
  await dialog.locator("button[type=submit]").click();
  await expect(
    page
      .getByRole("main")
      .getByText(/1,250\.5/)
      .first(),
  ).toBeVisible();
});

test("monthly costs say what is wrong with a comma for the cents", async ({ page }) => {
  await page.goto(`${DEMO}#/settings/costs`);
  const cost = page.getByLabel("Invoicing, per month");
  await refusesUnclear(page, cost, page.getByRole("button", { name: "Save", exact: true }));
  await cost.fill("1,250.50");
  await expect(cost).not.toHaveAttribute("aria-invalid");
  await cost.fill("200,000");
  await expect(page.getByText("Enter an amount from 0 to 100,000")).toBeVisible();
});

test("typing in front of the zero replaces it, so 12 never becomes 120", async ({ page }) => {
  const watched = watch(page);
  const click = (field: Locator) => field.click({ position: { x: 2, y: 10 } });
  await page.goto(`${DEMO}#/expenses/new`);
  await page.getByLabel(/^What was it for/).fill("Wire nuts");
  const amount = page.getByLabel(/^Amount/);
  await expect(amount).toHaveValue("0.00");
  await click(amount);
  await page.keyboard.type("12");
  await expect(amount).toHaveValue("12");
  // Only the zero. In a number that was typed, a click still puts the cursor where it is.
  await click(amount);
  await page.keyboard.type("3");
  await expect(amount).toHaveValue("312");
  await watched.check();

  await page.goto(`${DEMO}#/inventory/new`);
  const reorder = page.getByLabel(/^Reorder at/);
  await expect(reorder).toHaveValue("0");
  await click(reorder);
  await page.keyboard.type("12");
  await expect(reorder).toHaveValue("12");
});

test("moving the cursor cannot turn a first 12 into 120", async ({ page }) => {
  for (const key of ["ArrowLeft", "Home", "End"]) {
    await page.goto(`${DEMO}#/expenses/new`);
    const amount = page.getByLabel(/^Amount/);
    await amount.click();
    await amount.press(key);
    await page.keyboard.type("12");
    expect(await amount.inputValue()).toBe("12");
    await amount.fill("0");
    await amount.press("End");
    await page.keyboard.type(".5");
    expect(await amount.inputValue()).toBe("0.5");
    await page.goto(`${DEMO}#/expenses`);
    await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();
    await page.reload();
  }
});

test("a cleared expense and a zero revisited both give way to the first digit", async ({
  page,
}) => {
  await page.goto(`${DEMO}#/expenses/new`);
  const amount = page.getByLabel(/^Amount/);
  await amount.fill("5");
  await page.goto(`${DEMO}#/customers`);
  await expect(amount).toHaveCount(0);
  await page.goto(`${DEMO}#/expenses/new`);
  await page.getByRole("button", { name: "Clear what I typed" }).click();
  await expect(amount).toHaveValue("0.00");
  await amount.press("Home");
  await page.keyboard.type("7");
  await expect(amount).toHaveValue("7");
  await amount.fill("0");
  await amount.press("Tab");
  await amount.press("End");
  await page.keyboard.type("0.5");
  await expect(amount).toHaveValue("0.5");
  await amount.fill("0");
  await page.getByRole("button", { name: "Add expense" }).click();
  await expect(amount).toHaveAttribute("aria-invalid", "true");
  await amount.press("Home");
  await page.keyboard.insertText("12.50");
  await expect(amount).toHaveValue("12.50");
});

test("saving zero tax does not leave a trailing zero on the next edit", async ({ page }) => {
  await page.goto(`${DEMO}#/settings`);
  const tax = page.getByLabel(/^Tax rate/);
  await tax.fill("0");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  await tax.press("Home");
  await page.keyboard.type("7");
  await expect(tax).toHaveValue("7");
});

const FORMS = [
  ["time/new", /^Day/, "Log hours", /^Hours/],
  ["expenses/new", /^Date on the receipt/, "Add expense", /^Amount/],
] as const;

test("a year typed as 26 is refused, with the year that was meant", async ({ page }) => {
  const watched = watch(page);
  const [year = "", month = "", day = ""] = (await today(page)).split("-");
  for (const [form, label, button, amount] of FORMS) {
    await page.goto(`${DEMO}#/${form}`);
    if (form === "time/new") await page.getByLabel(/^Job/).selectOption({ index: 1 });
    else await page.getByLabel(/^What was it for/).fill("Ladder");
    await page.getByLabel(amount).fill("2");
    const field = page.getByLabel(label);
    await field.focus();
    // The browser moves on to the next part of the date by itself.
    await page.keyboard.type(`${month}${day}${year.slice(2)}`);
    await expect(field).toHaveValue(`00${year.slice(2)}-${month}-${day}`);
    await page.getByRole("button", { name: button, exact: true }).click();
    const words = new RegExp(`^[A-Z][a-z]{2} \\d+, 00${year.slice(2)}\\. Did you mean ${year}\\?$`);
    await expect(page.getByText(words)).toBeVisible();
    await expect(field).toBeFocused();
    await watched.check();
  }
});

test("a day of 14 months ago is saved after one question", async ({ page }) => {
  const watched = watch(page);
  await page.goto(DEMO);
  const old = await page.evaluate(() => {
    const day = new Date();
    day.setMonth(day.getMonth() - 14, 12);
    return day.toLocaleDateString("en-CA");
  });
  for (const [form, label, button, amount] of FORMS) {
    await page.goto(`${DEMO}#/${form}`);
    if (form === "time/new") await page.getByLabel(/^Job/).selectOption({ index: 1 });
    else await page.getByLabel(/^What was it for/).fill("Ladder");
    await page.getByLabel(amount).fill("2");
    await page.getByLabel(label).fill(old);
    const save = page.getByRole("button", { name: button, exact: true });
    const question = page.getByText(/ is more than a year ago\. Is that right\?$/);

    // A double click asks. It does not answer.
    await save.dblclick();
    await expect(question).toBeVisible();
    await page.waitForTimeout(800);
    await expect(question).toBeVisible();
    await watched.check();

    // Another date is another question, and a recent one is none.
    await page.getByLabel(label).fill(await today(page));
    await expect(question).toBeHidden();
    await page.getByLabel(label).fill(old);

    await save.click();
    await page.getByRole("button", { name: "Yes, save it" }).click();
    await expect(page).toHaveURL(new RegExp(`#/${form.split("/")[0]}/(?!new)`));
    if (form !== "time/new") continue;

    // Asked once: the same date is not news when something else is changed later.
    await page.getByRole("link", { name: "Edit", exact: true }).click();
    await page.getByLabel(/^Work done/).fill("New panel");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("main").getByText("New panel").first()).toBeVisible();
    await expect(page).not.toHaveURL(/edit$/);
  }
});
