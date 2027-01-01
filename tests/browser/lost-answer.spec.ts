/* A save that reaches the server, whose answer never comes, and a person who leaves and comes back. */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { type Running, SERVER, setUp, startServer } from "./running.ts";

const main = (page: Page) => page.getByRole("main");
const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
const UNSURE = "no answer came, so it may be saved already";

let server: Running;
let number = 0;
async function post<T>(page: Page, path: string, input: object): Promise<T> {
  const data = { input, shownCurrency: "USD", receiptKey: `lost-answer-step-${++number}` };
  const answer = await page.request.post(`${SERVER}/api/${path}`, { data });
  expect(answer.status(), await answer.text()).toBe(200);
  return answer.json();
}

/** The next save arrives and is done, and the page never hears of it. */
const loseAnswer = (page: Page, path: string) =>
  page.route(
    `**/api/${path}`,
    async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );

async function leaveAndReturn(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Settings", exact: true }).first().click();
  await expect(main(page).getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.goBack();
}

test.beforeEach(async ({ page }) => {
  server = await startServer(mkdtempSync(join(tmpdir(), "lost-answer-test-")));
  await setUp(page, server);
  for (const id of ["expenses", "inventory"]) await post(page, "base/setModule", { id, on: true });
  await page.reload();
});
test.afterEach(() => server?.stop());

async function fillExpense(page: Page): Promise<void> {
  await main(page)
    .getByLabel(/^What was it for/)
    .fill("Oil");
  await main(page)
    .getByLabel(/^Amount/)
    .fill("39.84");
}

async function sendExpense(page: Page): Promise<void> {
  await page.goto(`${SERVER}/#/expenses/new`);
  await fillExpense(page);
  await loseAnswer(page, "expenses/add");
  await button(page, "Add expense").click();
  await expect(main(page)).toContainText("Cannot reach the server");
}

test("an expense is saved once, also after a visit to another page", async ({ page }) => {
  await sendExpense(page);
  await leaveAndReturn(page);
  await expect(main(page).getByLabel(/^Amount/)).toHaveValue("39.84");
  await expect(main(page)).toContainText(UNSURE);
  await page.goBack();
  await page.goForward();
  await button(page, "Add expense").click();
  await expect(page.locator(".said")).toContainText("Expense added");
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(1);
  // The next one, with the same words and amount, is another expense.
  await page.goto(`${SERVER}/#/expenses/new`);
  await expect(main(page).getByLabel(/^Amount/)).not.toHaveValue("39.84");
  await fillExpense(page);
  await button(page, "Add expense").click();
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(2);
});

test("after Clear, the same words and amount are another expense", async ({ page }) => {
  await sendExpense(page);
  await leaveAndReturn(page);
  await expect(main(page)).toContainText("what you type next is saved as another one");
  await button(page, "Clear what I typed").click();
  await expect(main(page)).not.toContainText(UNSURE);
  await fillExpense(page);
  await loseAnswer(page, "expenses/add");
  await button(page, "Add expense").click();
  await expect(main(page)).toContainText("Cannot reach the server");
  // The second one has a number of its own, and that one is kept too.
  await leaveAndReturn(page);
  await expect(main(page)).toContainText(UNSURE);
  await button(page, "Add expense").click();
  await expect(page.locator(".said")).toContainText("Expense added");
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(2);
});

test("Clear while the first save is still under way makes the next one another", async ({
  page,
}) => {
  await page.goto(`${SERVER}/#/expenses/new`);
  await fillExpense(page);
  let letGo = () => {};
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route(
    "**/api/expenses/add",
    async (route) => {
      await held;
      await route.continue();
    },
    { times: 1 },
  );
  await button(page, "Add expense").click();
  await leaveAndReturn(page);
  await button(page, "Clear what I typed").click();
  await fillExpense(page);
  await button(page, "Add expense").click();
  await expect(page.locator(".said")).toContainText("Expense added");
  letGo();
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(2);
});

test("a correction after coming back says what the first try saved", async ({ page }) => {
  await sendExpense(page);
  await leaveAndReturn(page);
  await main(page)
    .getByLabel(/^Amount/)
    .fill("49.84");
  await button(page, "Add expense").click();
  await expect(main(page)).toContainText("Your first try was saved");
  await expect(main(page)).not.toContainText(UNSURE);
  await expect(main(page).getByLabel(/^Amount/)).toHaveValue("49.84");
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(1);
});

/** Three are used, and the page does not hear of it. Then it is left and opened again. */
async function useThree(page: Page): Promise<void> {
  const { id: customerId } = await post<{ id: string }>(page, "base/addCustomer", { name: "Oak" });
  const job = { customerId, title: "Fan", billing: "actual" };
  const { id: jobId } = await post<{ id: string }>(page, "base/addJob", job);
  await post(page, "inventory/addPart", {
    name: "Breaker",
    unit: "each",
    onHand: 1000,
    costCents: 500,
    priceCents: 900,
    warnAt: 0,
    orderSize: 1000,
  });
  await page.goto(`${SERVER}/#/inventory`);
  await page.goto(`${SERVER}/#/inventory/use?job=${jobId}`);
  await main(page).getByLabel(/^Part/).first().selectOption({ label: "Breaker" });
  await main(page)
    .getByLabel(/^How many/)
    .fill("3");
  await loseAnswer(page, "inventory/use");
  await button(page, "Use parts").click();
  await expect(main(page)).toContainText("Cannot reach the server");
  await leaveAndReturn(page);
  await expect(main(page).getByLabel(/^How many/)).toHaveValue("3");
  await expect(main(page)).toContainText(UNSURE);
}

const onShelf = async (page: Page) =>
  (await post<{ onHand: number }[]>(page, "inventory/parts", {})).map(({ onHand }) => onHand);

test("parts leave the shelf once, also after a visit to another page", async ({ page }) => {
  await useThree(page);
  await button(page, "Use parts").click();
  await expect(page.locator(".said")).toContainText("Parts used");
  expect(await onShelf(page)).toEqual([700]);
});

test("after Clear, three more of the same part leave the shelf too", async ({ page }) => {
  await useThree(page);
  await button(page, "Clear what I typed").click();
  await main(page).getByLabel(/^Part/).first().selectOption({ label: "Breaker" });
  await main(page)
    .getByLabel(/^How many/)
    .fill("3");
  await button(page, "Use parts").click();
  await expect(page.locator(".said")).toContainText("Parts used");
  expect(await onShelf(page)).toEqual([400]);
});

const rateNow = async (page: Page) => {
  type Saved = Record<string, { version: number; settings: { hourlyRateCents: number } }>;
  const { time } = await post<Saved>(page, "base/moduleSettings", {});
  return [time?.version, time?.settings.hourlyRateCents];
};

async function openRate(page: Page) {
  await button(page, "Time and billing settings").click();
  const rate = page.getByRole("dialog").getByLabel(/^Hourly rate/);
  await expect(rate).toBeVisible();
  return rate;
}

/** A new rate is saved, and the page does not hear of it. Then it is left and opened again. */
async function saveRate(page: Page) {
  await post(page, "base/setModule", { id: "time", on: true });
  await page.goto(`${SERVER}/#/settings/modules`);
  await page.reload();
  await (await openRate(page)).fill("97");
  await loseAnswer(page, "base/saveModuleSettings");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toContainText("Cannot reach the server");
  const saved = await rateNow(page);
  expect(saved[1]).toBe(9700);
  await page.goto(`${SERVER}/#/settings`);
  await expect(main(page).getByLabel(/^Currency/)).toBeVisible();
  await page.goBack();
  const rate = await openRate(page);
  await expect(rate).toHaveValue("97");
  await expect(dialog).toContainText(UNSURE);
  await expect(dialog).not.toContainText("This is not saved yet");
  return { dialog, rate, saved };
}

test("a module setting is saved once, and nobody is told that it was not", async ({ page }) => {
  const { dialog, saved } = await saveRate(page);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".said")).toContainText("Saved");
  await expect(dialog).toBeHidden();
  expect(await rateNow(page)).toEqual(saved);
});

test("a corrected module setting says that the first try was saved", async ({ page }) => {
  const { dialog, rate, saved } = await saveRate(page);
  await rate.fill("103");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toContainText("Your first try was saved");
  await expect(dialog).not.toContainText("Someone else");
  expect(await rateNow(page)).toEqual(saved);
  // Having read that, the person can still save the correction.
  await page.waitForTimeout(2100);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await rateNow(page))[1]).toBe(10_300);
});

test("open save: Use may rebuild the hours form, not repeat the visit", async ({ page }) => {
  for (const id of ["time", "scheduling", "invoices"])
    await post(page, "base/setModule", { id, on: true });
  const { person, today } = await post<{ person: { id: string }; today: string }>(
    page,
    "base/start",
    {},
  );
  const { id: customerId } = await post<{ id: string }>(page, "base/addCustomer", { name: "Elm" });
  const { id: jobId } = await post<{ id: string }>(page, "base/addJob", {
    customerId,
    title: "Pump",
    billing: "actual",
  });
  await post(page, "base/saveModuleSettings", {
    id: "time",
    version: 2,
    values: { hourlyRateCents: 9500, taxHours: false },
  });
  await post(page, "scheduling/book", {
    jobId,
    personId: person.id,
    day: today,
    start: "09:00",
    end: "11:00",
  });
  await page.reload();
  await page.goto(`${SERVER}/#/time/new`);
  const use = page.getByRole("button", { name: /^Use / });
  await use.click();
  await loseAnswer(page, "time/log");
  await button(page, "Log hours").click();
  await expect(main(page)).toContainText("Cannot reach");
  await use.click();
  await button(page, "Log hours").click();
  await expect(page.locator(".said")).toContainText("Hours logged");
  await page.goto(`${SERVER}/#/time/approve`);
  await expect(page.getByRole("button", { name: /^Approve .*Olive/ })).toContainText("2 hours");
});

test("open save: a new stock figure does not hide the count we sent", async ({ page }) => {
  const { id } = await post<{ id: string }>(page, "inventory/addPart", {
    name: "Hose",
    unit: "each",
    onHand: 1000,
    costCents: 500,
    priceCents: 900,
    warnAt: 0,
    orderSize: 1000,
  });
  await page.goto(`${SERVER}/#/inventory/${id}`);
  await button(page, "Count").click();
  const dialog = page.getByRole("dialog");
  const submit = dialog.getByRole("button", { name: "Save the count" });
  await dialog.getByLabel(/^Counted/).fill("8");
  await dialog.getByLabel(/^Why is it/).fill("Checked twice");
  await loseAnswer(page, "inventory/count");
  await submit.click();
  await expect(dialog).toContainText("Cannot reach");
  await page.goto(`${SERVER}/#/settings`);
  await expect(main(page).getByLabel(/^Currency/)).toBeVisible();
  await page.goBack();
  await button(page, "Count").click();
  await expect(dialog).toContainText(UNSURE);
  await expect(dialog.getByLabel(/^Why is it/)).toHaveValue("Checked twice");
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(main(page).getByText(/Counted 8, it was 10/)).toHaveCount(1);
});

test("open save: turning a module off and on cannot settle an expense", async ({ page }) => {
  await sendExpense(page);
  await post(page, "base/setModule", { id: "expenses", on: false });
  await button(page, "Add expense").click();
  await expect(main(page)).toContainText("turned off");
  await post(page, "base/setModule", { id: "expenses", on: true });
  await leaveAndReturn(page);
  await button(page, "Add expense").click();
  await expect(page.locator(".said")).toContainText("Expense added");
  await page.goto(`${SERVER}/#/expenses`);
  await expect(main(page).getByText("Oil")).toHaveCount(1);
});

for (const saved of [false, true])
  test(`open save: ${saved ? "a late answer protects a correction" : "a dropped entry can be recovered after Clear"}`, async ({
    page,
  }) => {
    await page.goto(`${SERVER}/#/expenses/new`);
    await fillExpense(page);
    const held = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    await page.route(
      "**/api/expenses/add",
      async (route) => {
        const response = saved ? await route.fetch() : undefined;
        ready.resolve();
        await held.promise;
        if (response) await route.fulfill({ response });
        else await route.abort();
      },
      { times: 1 },
    );
    const add = button(page, "Add expense");
    const amount = main(page).getByLabel(/^Amount/);
    await add.click();
    await ready.promise;
    await leaveAndReturn(page);
    if (!saved) {
      await button(page, "Clear what I typed").click();
      await fillExpense(page);
    }
    await amount.fill("49.84");
    if (!saved) {
      await add.click();
      await expect(page.locator(".said")).toContainText("Expense added");
    }
    held.resolve();
    if (saved) {
      await expect(main(page)).toContainText(/first try was saved.*39.84/);
      await add.click();
      await expect(amount).toHaveValue("49.84");
      await expect(main(page)).toContainText("separate entry");
    } else {
      await expect(page.getByRole("alert").filter({ hasText: "Not saved" })).toContainText("39.84");
      await page.getByRole("button", { name: "Get my entry back" }).click();
      await expect(amount).toHaveValue("39.84");
    }
    await page.goto(`${SERVER}/#/expenses`);
    await expect(main(page).getByText("Oil")).toHaveCount(1);
  });

test("open save: the earlier rate and today's rate are both shown before closing", async ({
  page,
}) => {
  const { dialog, saved } = await saveRate(page);
  await post(page, "base/saveModuleSettings", {
    id: "time",
    version: saved[0],
    values: { hourlyRateCents: 12100, taxHours: false },
  });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toContainText("$97.00");
  await expect(dialog).toContainText("Saved now: $121.00");
  expect((await rateNow(page))[1]).toBe(12100);
});
