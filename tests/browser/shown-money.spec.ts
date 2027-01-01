import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { DEMO, SERVER, setUp, startDemo, startServer } from "./running.ts";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function look(page: Page, info: TestInfo, name: string) {
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({ path: info.outputPath(`${name}-${width}.png`), fullPage: true });
  }
}

for (const kind of ["expense", "in flight", "rate", "invoice", "example", "restored"]) {
  test(`two tabs: check dollar amounts before saving euros (${kind})`, async ({
    page,
    context,
  }, info) => {
    const demo = kind === "example";
    const home = demo ? DEMO : `${SERVER}/`;
    const server = demo
      ? await startDemo()
      : await startServer(mkdtempSync(join(tmpdir(), "money-test-")));
    try {
      if (!demo) {
        await setUp(page, server);
        for (const id of ["time", "expenses", "invoices"]) {
          const response = await page.request.post(`${home}api/base/setModule`, {
            data: { input: { id, on: true }, receiptKey: `money-test-enable-${id}` },
          });
          expect(response.ok()).toBeTruthy();
        }
        await page.reload();
        await expect(page.getByRole("link", { name: "Expenses", exact: true })).toBeVisible();
      }
      const invoice = kind === "invoice";
      const rate = kind === "rate";
      if (invoice) {
        const response = await page.request.post(`${home}api/base/addCustomer`, {
          data: { input: { name: "Oak" }, receiptKey: "money-test-customer" },
        });
        const { id } = await response.json();
        await page.goto(`${home}#/invoices/new?customer=${id}`);
        await button(page, "Create a blank invoice").click();
        await page.getByLabel(/^Description/).fill("Fan");
      } else if (rate) {
        await page.goto(`${home}#/settings/modules`);
        await button(page, "Time and billing settings").click();
      } else {
        await page.goto(`${home}#/expenses/new`);
        await page.getByLabel(/^What was it for/).fill("Oil");
      }
      const field = page.getByLabel(invoice ? /^Unit price/ : rate ? /^Hourly rate/ : /^Amount/);
      const sign = page.locator(".with-unit").filter({ has: field });
      const typed = invoice ? "190" : "95";
      await field.fill(typed);
      await expect(sign).toContainText("$");
      const save = button(page, invoice ? "Save draft" : rate ? "Save" : "Add expense");
      const other = await context.newPage();
      await other.goto(`${home}#/settings`);
      await other.getByLabel(/^Currency/).selectOption("EUR");
      const delayed = kind === "in flight";
      if (delayed) {
        await page.route(
          "**/api/expenses/add",
          async (route) => {
            await button(other, "Save").click();
            await expect(other.locator(".said")).toContainText("Saved");
            await route.continue();
          },
          { times: 1 },
        );
      } else {
        if (kind === "restored") await page.goto(`${home}#/settings`);
        await button(other, "Save").click();
        if (demo) {
          await expect(button(other, "Change to EUR")).toBeVisible();
          await look(other, info, "all-counts");
          await button(other, "Change to EUR").click();
        }
        await expect(other.locator(".said")).toContainText("Saved");
        if (kind === "restored") {
          await page.goto(`${home}#/expenses/new`);
          await expect(field).toHaveValue(typed);
        }
      }
      await save.click();
      await expect(
        page.getByText(/currency is now EUR\. Nothing was saved\. Check the amounts/).first(),
      ).toBeVisible();
      await expect(field).toHaveValue(typed);
      await expect(sign).toContainText("€");
      await look(page, info, kind);
      await page.waitForTimeout(2200);
      await save.click();
      if (rate) await expect(page.getByRole("dialog")).toBeHidden();
      else await expect(page.locator("main")).toContainText(`€${typed}.00`);
    } finally {
      await server.stop();
    }
  });
}

test("an older company page cannot switch back without review", async ({ page, context }, info) => {
  const server = await startServer(mkdtempSync(join(tmpdir(), "company-test-")));
  try {
    await setUp(page, server);
    await page.goto(`${SERVER}/#/settings`);
    const currency = page.getByLabel(/^Currency/);
    await currency.selectOption("GBP");
    const other = await context.newPage();
    await other.goto(`${SERVER}/#/settings`);
    await other.getByLabel(/^Currency/).selectOption("EUR");
    await button(other, "Save").click();
    await expect(other.locator(".said")).toContainText("Saved");
    await button(page, "Save").click();
    await expect(page.locator("main")).toContainText("The currency is now EUR. Nothing was saved.");
    await expect(currency).toHaveValue("GBP");
    await look(page, info, "company");
    await other.reload();
    await expect(other.getByLabel(/^Currency/)).toHaveValue("EUR");
    await page.waitForTimeout(2100);
    await button(page, "Save").click();
    await expect(page.locator(".said")).toContainText("Saved");
    await other.reload();
    await expect(other.getByLabel(/^Currency/)).toHaveValue("GBP");
  } finally {
    await server.stop();
  }
});

test("a page from before the update says to copy and reload", async ({ page }, info) => {
  const server = await startServer(mkdtempSync(join(tmpdir(), "older-page-test-")));
  try {
    await setUp(page, server);
    const data = { input: { id: "expenses", on: true }, receiptKey: "older-page-enable" };
    expect((await page.request.post(`${SERVER}/api/base/setModule`, { data })).ok()).toBeTruthy();
    await page.reload();
    await page.goto(`${SERVER}/#/expenses/new`);
    await page.getByLabel(/^What was it for/).fill("Oil");
    await page.getByLabel(/^Amount/).fill("95");
    // Version 0.1.0 did not say which currency was on the page.
    await page.route("**/api/expenses/add", (route) => {
      const { shownCurrency: _, ...sent } = route.request().postDataJSON();
      return route.continue({ postData: JSON.stringify(sent) });
    });
    await button(page, "Add expense").click();
    const main = page.locator("main");
    await expect(main).toContainText("This page is from an older version. Nothing was saved.");
    await expect(main).toContainText("Copy what you typed, then reload the page.");
    await page.setViewportSize({ width: 390, height: 844 });
    await button(page, "Add expense").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2200);
    await button(page, "Add expense").click();
    await expect(page.getByText("This page is from an older version").first()).toBeInViewport();
    // That version does not move to the reason, so the fields near the button say it as well.
    await expect(
      page.getByText(
        "Not saved. This page is from before an update. Note what you typed, then reload.",
      ),
    ).not.toHaveCount(0);
    await expect(page.getByLabel(/^Amount/)).toHaveValue("95");
    await look(page, info, "older-page");
  } finally {
    await server.stop();
  }
});

test("the currency question and billed hours use the invoice rate", async ({ page }, info) => {
  const server = await startServer(mkdtempSync(join(tmpdir(), "hours-test-")));
  let number = 0;
  async function post<T>(path: string, input: object, shownCurrency = "USD"): Promise<T> {
    const data = { input, shownCurrency, receiptKey: `time-invoice-step-${++number}` };
    const answer = await page.request.post(`${SERVER}/api/${path}`, { data });
    expect(answer.status(), await answer.text()).toBe(200);
    return answer.json();
  }
  try {
    await setUp(page, server);
    for (const id of ["time", "invoices"]) await post("base/setModule", { id, on: true });
    const { today } = await post<{ today: string }>("base/start", {});
    const { id: customerId } = await post<{ id: string }>("base/addCustomer", { name: "Oak" });
    const { id: jobId } = await post<{ id: string }>("base/addJob", {
      customerId,
      title: "Fan",
      billing: "actual",
    });
    const { id } = await post<{ id: string }>("time/log", { jobId, day: today, hours: 200 });
    await post("time/approve", { rateCents: 0, entries: [{ id, version: 1, charge: true }] });
    const rate = (version: number, hourlyRateCents: number, sign = "USD") =>
      post(
        "base/saveModuleSettings",
        { id: "time", version, values: { hourlyRateCents, taxHours: false } },
        sign,
      );
    await rate(2, 9500);
    const draft = await post<{ id: string }>("invoices/addInvoice", {
      customerId,
      work: [{ ref: `time/${id}`, shownCents: 19000 }],
    });
    const { review } = await post<{ review: string }>("invoices/invoice", draft);
    await post("invoices/sendInvoice", { ...draft, version: 1, review, totalCents: 19000 });
    await rate(3, 0);
    await page.goto(`${SERVER}/#/settings`);
    await page.reload();
    await page.getByLabel(/^Currency/).selectOption("EUR");
    await button(page, "Save").click();
    const main = page.locator("main");
    await expect(main).toContainText("Billed hours: 1");
    await expect(main).toContainText("Billing these hours later or again uses EUR.");
    await look(page, info, "question");
    await button(page, "Change to EUR").click();
    await expect(page.locator(".said")).toContainText("Saved");
    await rate(4, 13300, "EUR");
    await page.goto(`${SERVER}/#/time/${id}`);
    await expect(main).toContainText("$190.00, at $95.00 per hour");
    await expect(main).toContainText("INV-1001");
    await look(page, info, "hours");
    await page.goto(`${SERVER}/#/invoices/${draft.id}`);
    await expect(page.locator(".paper")).toContainText("$190.00");
    await post("invoices/voidInvoice", { ...draft, version: 2, reason: "Rebill" }, "EUR");
    await page.goto(`${SERVER}/#/invoices/new?customer=${customerId}`);
    await button(page, "Create a draft for €190.00").click();
    await expect(page.locator(".paper")).toContainText("€190.00");

    // The same hours for one flat price, and then billed again.
    await page.getByRole("link", { name: "Edit", exact: true }).first().click();
    await page.getByLabel(/^Quantity/).fill("1");
    await page.getByLabel(/^Unit price/).fill("250");
    await button(page, "Save draft").click();
    await expect(page.locator(".paper")).toContainText("€250.00");
    await page.goto(`${SERVER}/#/time/${id}`);
    await expect(main).toContainText("€250.00, as changed on the invoice");
    await look(page, info, "flat");
    await page.goBack();
    await button(page, "Delete draft").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: /^Delete/ })
      .click();
    await expect(main).toContainText("No drafts.");
    await page.goto(`${SERVER}/#/invoices/new?customer=${customerId}`);
    await expect(button(page, "Create a draft for €190.00")).toBeVisible();
  } finally {
    await server.stop();
  }
});
