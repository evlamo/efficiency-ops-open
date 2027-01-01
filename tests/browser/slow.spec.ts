/* A save that takes long: pressing again does nothing, and a refusal or a lost connection ends that. */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { type Running, SERVER, setUp, startServer, watch } from "./running.ts";

const SLOW_MS = 2000;
let folder: string;
let server: Running;

test.beforeEach(async ({ page }) => {
  folder = mkdtempSync(join(tmpdir(), "browser-test-"));
  server = await startServer(folder);
  await setUp(page, server);
  await page.getByRole("switch", { name: /Pipeline/ }).click();
  await expect(page.getByRole("link", { name: "Pipeline" })).toBeVisible();
});
test.afterEach(async () => {
  await server.stop();
  rmSync(folder, { recursive: true, force: true });
});

let count = 0;
async function ask<T>(page: Page, operation: string, input: object): Promise<T> {
  count += 1;
  const data = { input, receiptKey: `slow-test-number-${count}`, shownCurrency: "USD" };
  const answer = await page.request.post(`${SERVER}/api/${operation}`, { data });
  expect(answer.status(), await answer.text()).toBe(200);
  return (await answer.json()) as T;
}

/** Makes one action slow, and counts how often it is asked for. */
async function slowDown(page: Page, operation: string): Promise<{ asked: number }> {
  const counted = { asked: 0 };
  await page.route(`**/api/${operation}`, async (route) => {
    counted.asked += 1;
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    await route.continue();
  });
  return counted;
}

/** A deal with a quote that can be sent, open on a phone. There the next step takes its place. */
async function openQuote(page: Page): Promise<string> {
  const customer = await ask<{ id: string }>(page, "base/addCustomer", { name: "Harbor Cafe" });
  const people = await ask<{ id: string }[]>(page, "base/people", {});
  const deal = await ask<{ id: string }>(page, "pipeline/addDeal", {
    title: "New lights",
    customerId: customer.id,
    ownerId: people[0]?.id,
  });
  await ask(page, "pipeline/saveQuote", {
    id: deal.id,
    version: 1,
    lines: [{ description: "Lights", quantity: 100, unitCents: 50_000 }],
    discountPercent: 0,
    billing: "fixed",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${SERVER}/#/pipeline/${deal.id}`);
  return deal.id;
}

test("a sent quote keeps its title and recipient until a new revision is sent", async ({
  page,
}) => {
  const id = await openQuote(page);
  await button(page, "Mark as sent").click();
  const paper = page.locator(".paper");
  await expect(paper).toContainText("Q-1001");
  const first = await paper.innerText();
  const { deal } = await ask<{ deal: { customerId: string; ownerId: string } }>(
    page,
    "pipeline/deal",
    { id },
  );
  await ask(page, "pipeline/editDeal", {
    id,
    version: 3,
    title: "Roof work",
    customerId: deal.customerId,
    ownerId: deal.ownerId,
  });
  await ask(page, "base/editCustomer", {
    id: deal.customerId,
    version: 1,
    name: "North Shop",
    address: "8 North Lane",
    contact: "Lee",
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Roof work" })).toBeVisible();
  await expect(page.getByText(/changed since this quote was sent/)).toBeVisible();
  expect(await paper.innerText()).toBe(first);
  await page.emulateMedia({ media: "print" });
  await expect(paper).toContainText("Harbor Cafe");
  await expect(page.getByText(/changed since this quote was sent/)).toBeHidden();
  await page.emulateMedia({ media: "screen" });
  await page.goto(`${SERVER}/#/pipeline`);
  const file = page.waitForEvent("download");
  await button(page, "Save all deals as CSV").click();
  const csv = readFileSync(await (await file).path(), "utf8");
  expect(csv).toContain("New lights,Harbor Cafe,");
  expect(csv).not.toMatch(/Roof work|North Shop/);
  await page.goto(`${SERVER}/#/pipeline/${id}`);
  await page.getByRole("link", { name: "Edit quote" }).click();
  await button(page, "Save quote").click();
  await button(page, "Mark as sent").click();
  await expect(button(page, "Mark as won")).toBeVisible();
  for (const part of ["Roof work", "North Shop", "Lee", "8 North Lane"])
    await expect(paper).toContainText(part);
});

async function changeCurrency(page: Page) {
  const { company } = await ask<{ company: object }>(page, "base/start", {});
  const { review } = await ask<{ review: string }>(page, "base/currencyImpact", {});
  await ask(page, "base/saveCompany", {
    ...company,
    currency: "EUR",
    currencyReview: `${review}:EUR`,
  });
}

test("a revision explains the move from dollars to euros", async ({ page }, info) => {
  await openQuote(page);
  await button(page, "Mark as sent").click();
  await expect(page.locator(".paper")).toContainText("Q-1001");
  await changeCurrency(page);
  await page.reload();
  await expect(page.locator(".paper")).toContainText("$500.00");
  await page.getByRole("link", { name: "Edit quote" }).click();
  await expect(page.locator("main")).toContainText("It was sent in USD. This revision uses EUR.");
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.screenshot({ path: info.outputPath(`revision-${width}.png`), fullPage: true });
  }
  await button(page, "Save quote").click();
  await expect(page.locator(".paper")).toContainText("€500.00");
});

test("a draft explains why its tax did not change with Settings", async ({ page }) => {
  await openQuote(page);
  const { company } = await ask<{ company: object }>(page, "base/start", {});
  await ask(page, "base/saveCompany", { ...company, taxPercent: 925 });
  await page.reload();
  await expect(page.locator("main")).toContainText(/draft keeps 0%.*Settings.*9.25%/);
});

test("a first amount arriving after Settings opened also gets a question", async ({ page }) => {
  await page.goto(`${SERVER}/#/settings`);
  await page.getByLabel(/^Currency/).selectOption("EUR");
  await ask(page, "base/saveCosts", {
    version: 1,
    rows: [{ kind: "Hosting", yearlyCents: 12000 }],
  });
  await button(page, "Save").click();
  await expect(page.locator("main")).toContainText("$120.00 becomes €120.00");
  await expect(button(page, "Keep USD")).toBeVisible();
  const { company } = await ask<{ company: { currency: string } }>(page, "base/start", {});
  expect(company.currency).toBe("USD");
});

test("changing currency asks again if more amounts arrived", async ({ page }) => {
  await openQuote(page);
  await page.goto(`${SERVER}/#/settings`);
  const currency = page.getByLabel(/^Currency/);
  await currency.selectOption("EUR");
  await button(page, "Save").click();
  const main = page.locator("main");
  await expect(main).toContainText("$500.00 becomes €500.00");
  await button(page, "Keep USD").click();
  await expect(currency).toHaveValue("USD");
  await currency.selectOption("EUR");
  await button(page, "Save").click();
  await expect(button(page, "Change to EUR")).toBeVisible();
  await ask(page, "base/setModule", { id: "expenses", on: true });
  const { today } = await ask<{ today: string }>(page, "base/start", {});
  await ask(page, "expenses/add", {
    title: "Wire",
    amountCents: 5000,
    day: today,
    paidWith: "company",
  });
  await button(page, "Change to EUR").click();
  await expect(main).toContainText("Expenses: 1");
  const current = async () =>
    (await ask<{ company: { currency: string } }>(page, "base/start", {})).company.currency;
  expect(await current()).toBe("USD");
  await button(page, "Change to EUR").click();
  await expect.poll(current).toBe("EUR");
});

test("a quote changed elsewhere needs another look before sending", async ({ page }) => {
  const id = await openQuote(page);
  await expect(page.locator(".paper")).toContainText("$500.00");
  await changeCurrency(page);
  await button(page, "Mark as sent").click();
  await expect(page.locator(".paper")).toContainText("€500.00");
  expect(await stageOf(page, id)).toBe("new");
  await expect(page.getByText(/review/i).first()).toBeVisible();
  await button(page, "Mark as sent").click();
  await expect(button(page, "Mark as won")).toBeVisible();
});

async function accepted(page: Page) {
  await page.getByRole("switch", { name: /Invoic/ }).click();
  await expect(page.getByRole("link", { name: "Invoices" })).toBeVisible();
  const id = await openQuote(page);
  await button(page, "Mark as sent").click();
  // This is the same spot as the previous button. Wait out the double press guard.
  await expect(button(page, "Mark as won")).toBeVisible();
  await page.waitForTimeout(900);
  await button(page, "Mark as won").click();
  await expect.poll(() => stageOf(page, id)).toBe("won");
  await page.waitForTimeout(900);
  const { deal } = await ask<{ deal: { customerId: string } }>(page, "pipeline/deal", { id });
  return { customerId: deal.customerId, work: [{ ref: `pipeline/${id}`, shownCents: 50_000 }] };
}

test("a draft cannot be sent to a changed recipient without review", async ({ page }) => {
  const work = await accepted(page);
  const { id } = await ask<{ id: string }>(page, "invoices/addInvoice", work);
  await page.goto(`${SERVER}/#/invoices/${id}`);
  await expect(page.locator(".paper")).toContainText("Harbor Cafe");
  await ask(page, "base/editCustomer", {
    id: work.customerId,
    version: 1,
    name: "North Shop",
    address: "8 North Lane",
  });
  await button(page, "Mark as sent").click();
  await expect(page.locator(".paper")).toContainText("North Shop");
  await expect(button(page, "Mark as sent")).toBeVisible();
  await expect(page.getByText(/review/i).first()).toBeVisible();
  await button(page, "Mark as sent").click();
  await expect(page.locator(".paper")).toContainText("INV-1001");
});

test("a won price cannot be picked or drafted in another currency", async ({ page }) => {
  const work = await accepted(page);
  await changeCurrency(page);
  await page.goto(`${SERVER}/#/invoices/new?customer=${work.customerId}`);
  await expect(page.locator("main")).toContainText(/USD.*EUR/);
  await expect(page.locator("main")).not.toContainText("Ask an owner");
  await expect(page.locator("main")).toContainText(/reopen the deal/i);
  await expect(page.getByRole("checkbox")).toBeDisabled();
  const response = await page.request.post(`${SERVER}/api/invoices/addInvoice`, {
    data: { input: work, receiptKey: "currency-mismatch-1", shownCurrency: "EUR" },
  });
  expect(response.status()).toBe(409);
  expect(await response.text()).toMatch(/USD.*EUR/);
});

test("a won price already on a draft cannot be sent in another currency", async ({ page }) => {
  const work = await accepted(page);
  const { id } = await ask<{ id: string }>(page, "invoices/addInvoice", work);
  await changeCurrency(page);
  await page.goto(`${SERVER}/#/invoices/${id}`);
  await expect(page.locator("main")).toContainText(/cannot be sent.*USD.*EUR/);
  await button(page, "Mark as sent").click();
  await expect(page.locator("main")).toContainText(/USD.*EUR/);
  await expect(button(page, "Mark as sent")).toBeVisible();
});

for (const kind of ["dialog", "lines", "customer"]) {
  test(`saving locks the ${kind} and puts focus back after failure`, async ({ page }) => {
    if (kind === "customer") await page.goto(`${SERVER}/#/customers/new`);
    else {
      await openQuote(page);
      if (kind === "dialog") await button(page, "Mark as lost").click();
      else await page.getByRole("link", { name: "Edit quote" }).click();
    }
    const form = page.locator(kind === "dialog" ? "dialog form" : "main form");
    const field = form.locator(kind === "lines" ? "textarea" : "input").first();
    const submit = form.locator("button[type=submit]");
    const operation =
      kind === "dialog"
        ? "pipeline/loseDeal"
        : kind === "lines"
          ? "pipeline/saveQuote"
          : "base/addCustomer";
    await field.fill("Pond");
    await page.route(`**/api/${operation}`, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2400));
      if (kind === "lines") return route.abort("connectionreset");
      await route.fulfill({
        status: 400,
        json: { kind: "invalid", message: "Try again.", fields: {} },
      });
    });
    if (kind === "lines") await submit.click();
    else await field.press("Enter");
    await expect(submit).toHaveAttribute("aria-disabled", "true");
    expect(await field.isEditable()).toBe(false);
    await expect(form).toContainText(/Saving/);
    await page.keyboard.type(" West");
    await expect(field).toBeEditable();
    await expect(field).toHaveValue("Pond");
    await expect(kind === "lines" ? submit : field).toBeFocused();
  });
}

for (const fails of [true, false]) {
  test(`a window that is saving stays open until ${fails ? "it can say what went wrong" : "it is saved"}`, async ({
    page,
  }) => {
    const id = await openQuote(page);
    await button(page, "Mark as lost").click();
    const dialog = page.getByRole("dialog");
    const why = dialog.locator("input").first();
    await why.fill("Too dear");
    await page.route("**/api/pipeline/loseDeal", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
      await (fails ? route.abort("connectionreset") : route.continue());
    });
    await why.press("Enter");
    await expect(dialog).toContainText("Saving...");
    await expect(dialog.getByRole("button", { name: "Keep the deal" })).toBeDisabled();
    for (let press = 0; press < 3; press += 1) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(100);
      await expect(dialog).toContainText("Saving...", { timeout: 1 });
    }
    if (!fails) {
      await expect(dialog).toBeHidden();
      return expect(await stageOf(page, id)).toBe("lost");
    }
    await expect(dialog.locator(".notice")).toBeVisible();
    await expect(why).toHaveValue("Too dear");
    expect(await stageOf(page, id)).toBe("new");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });
}

const stageOf = async (page: Page, id: string) =>
  (await ask<{ deal: { stage: string } }>(page, "pipeline/deal", { id })).deal.stage;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Presses one spot again and again, whatever stands there by then. */
async function keepPressing(page: Page, name: string, wiggles: boolean): Promise<void> {
  const target = button(page, name);
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("The button is not on the page");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  for (const wait of [800, 800, 700, 300, 1]) {
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(wait);
    if (!wiggles) continue;
    await page.mouse.move(x, y - 60);
    await page.mouse.move(x, y);
  }
}

for (const wiggles of [false, true]) {
  const how = wiggles ? ", also when the mouse moves in between" : "";
  test(`pressing on while a save takes long does one thing${how}`, async ({ page }) => {
    const id = await openQuote(page);
    const sending = await slowDown(page, "pipeline/sendQuote");
    await keepPressing(page, "Mark as sent", wiggles);
    await expect(button(page, "Mark as won")).toBeVisible();
    await page.waitForTimeout(500);
    expect(sending.asked).toBe(1);
    expect(await stageOf(page, id)).toBe("quoted");

    // It is only the waiting that does not count. The next step still works.
    await page.waitForTimeout(800);
    await button(page, "Mark as won").click();
    await expect.poll(() => stageOf(page, id)).toBe("won");
  });
}

test("Enter again and again while a save takes long does one thing", async ({ page }) => {
  await page.goto(`${SERVER}/#/customers/new`);
  const adding = await slowDown(page, "base/addCustomer");
  await page.getByLabel("Name").fill("Harbor Cafe");
  for (const wait of [800, 800, 300, 400]) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(wait);
  }
  await expect(page.getByRole("heading", { name: "Harbor Cafe" })).toBeVisible();
  expect(adding.asked).toBe(1);
});

test("leaving a form while it is saved, and pressing again there, adds one record", async ({
  page,
}) => {
  const watched = watch(page);
  await page.goto(`${SERVER}/#/customers`);
  await page.getByRole("link", { name: "Add a customer" }).first().click();
  await slowDown(page, "base/addCustomer");
  await page.getByLabel("Name").fill("Harbor Cafe");
  await button(page, "Add customer").click();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel("Name")).toHaveValue("Harbor Cafe");
  await button(page, "Add customer").click();
  await expect(page.getByRole("heading", { name: "Harbor Cafe" })).toBeVisible();
  await page.waitForTimeout(SLOW_MS);
  expect(await ask<unknown[]>(page, "base/customers", {})).toHaveLength(1);

  // It was saved, so the form is empty the next time.
  await page.goto(`${SERVER}/#/customers/new`);
  await expect(page.getByLabel("Name")).toHaveValue("");
  await watched.check();
});

test("what was saved after the form was left and opened again does not come back", async ({
  page,
}) => {
  await page.goto(`${SERVER}/#/customers`);
  await page.getByRole("link", { name: "Add a customer" }).first().click();
  await slowDown(page, "base/addCustomer");
  await page.getByLabel("Name").fill("Harbor Cafe");
  await button(page, "Add customer").click();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel("Name")).toHaveValue("Harbor Cafe");
  await page.waitForTimeout(SLOW_MS + 500);
  await page.goto(`${SERVER}/#/customers`);
  await expect(page.getByRole("main").getByText("Harbor Cafe")).toBeVisible();
  await page.goto(`${SERVER}/#/customers/new`);
  await expect(page.getByLabel("Name")).toHaveValue("");
});

test("the button works again at once after a refusal and after a lost connection", async ({
  page,
}) => {
  await page.goto(`${SERVER}/#/customers/new`);
  await page.getByLabel("Name").fill("Harbor Cafe");
  let tries = 0;
  await page.route("**/api/base/addCustomer", async (route) => {
    tries += 1;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (tries === 1) return route.abort("connectionreset");
    if (tries > 2) return route.continue();
    await route.fulfill({
      status: 400,
      json: { kind: "invalid", message: "Not this time.", fields: {} },
    });
  });
  const save = button(page, "Add customer");
  await save.click();
  await page.waitForTimeout(300);
  // Without this the test would wait until the button is ready, and press only then.
  await save.click({ force: true });
  await expect(
    page.getByRole("alert").filter({ hasText: "Cannot reach the server" }),
  ).toBeVisible();
  expect(tries).toBe(1);
  await save.click();
  await expect(page.getByText("Not this time.")).toBeVisible();
  expect(tries).toBe(2);
  await save.click();
  await expect(page.getByRole("heading", { name: "Harbor Cafe" })).toBeVisible();
  expect(tries).toBe(3);
  expect(await ask<unknown[]>(page, "base/customers", {})).toHaveLength(1);
});
