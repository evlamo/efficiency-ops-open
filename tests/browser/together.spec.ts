/* Two people, or two tabs, that work on the same thing. The older screen is always the first one. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import { DEMO, type Running, SERVER, startDemo, startServer, watch } from "./running.ts";

const PASSWORD = "quiet harbor lamp";
const STALE = /^This changed while you had it open\..*Nothing was saved( from this page)?\./;

const dialogOf = (page: Page) => page.getByRole("dialog");
const button = (within: Page | Locator, name: string | RegExp) =>
  within.getByRole("button", { name, exact: true });
const refusalOn = (page: Page) => page.getByRole("alert").filter({ visible: true });
const said = (page: Page) => page.locator(".said");
const badge = (page: Page) => page.getByRole("main").locator(".badge").first();

/** No page may be wider than its screen, also not with a refusal on it. */
async function fitsSmallScreens(page: Page): Promise<void> {
  const before = page.viewportSize();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(wide, page.url()).toBeLessThanOrEqual(width);
  }
  if (before) await page.setViewportSize(before);
}

/** From one tremble of the finger to a slow second press. */
const DELAYS = [0, 80, 150, 250, 400, 700, 1000];

/** A press at the same place right after another one is a double click, so a new one takes a moment. */
const aMoment = (page: Page) => page.waitForTimeout(800);

/** Presses at once, without waiting until the button is ready, as a finger would. */
const press = (target: Locator) => target.evaluate((element: HTMLElement) => element.click());

async function pressTwice(target: Locator, delay: number): Promise<void> {
  await press(target);
  await target.page().waitForTimeout(delay);
  await press(target);
  await target.page().waitForTimeout(300);
}

async function enterTwice(field: Locator, delay: number): Promise<void> {
  await field.focus();
  await field.page().keyboard.press("Enter");
  await field.page().waitForTimeout(delay);
  await field.page().keyboard.press("Enter");
  await field.page().waitForTimeout(300);
}

test.describe("two people on one server", () => {
  let folder: string;
  let server: Running;
  let olive: Page;
  let mona: Page;

  /** Runs one action or query as the person who is signed in there, to get records quickly. */
  async function ask<T>(as: BrowserContext, name: string, input: object = {}): Promise<T> {
    const answer = await as.request.post(`${SERVER}/api/${name}`, {
      data: { input, shownCurrency: "USD" },
    });
    expect(answer.ok(), `${name}: ${await answer.text()}`).toBe(true);
    return answer.json();
  }

  async function invite(browser: Browser, name: string, email: string, role: string) {
    const { id } = await ask<{ id: string }>(olive.context(), "base/addPerson", {
      ...{ name, email, role },
    });
    const token = await ask<string>(olive.context(), "account/makeLink", { id });
    const theirs = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await ask(theirs, "account/join", { token, password: PASSWORD });
    return theirs;
  }

  test.beforeEach(async ({ page, browser }) => {
    folder = mkdtempSync(join(tmpdir(), "browser-test-"));
    server = await startServer(folder);
    olive = page;
    await page.goto(SERVER);
    // It is printed right after the address.
    await expect.poll(() => server.output()).toMatch(/Setup code: \S+\n/);
    const setupCode = /Setup code: (\S+)/.exec(server.output())?.[1] ?? "";
    await page.getByLabel("Setup code").fill(setupCode);
    await page.getByLabel("Company name").fill("Acme Repairs");
    await page.getByLabel("Your name").fill("Olive Oak");
    await page.getByLabel("Your email").fill("olive@example.com");
    await page.getByLabel("Password").fill(PASSWORD);
    await button(page, "Set up").click();
    await expect(page.getByRole("switch", { name: /Pipeline/ })).toBeVisible();
    for (const id of ["approvals", "expenses", "invoices", "pipeline"]) {
      await ask(page.context(), "base/setModule", { id, on: true });
    }
    await page.reload();
    await expect(page.getByRole("switch", { name: /Pipeline/ })).toBeChecked();
    const theirs = await invite(browser, "Mona Manager", "mona@example.com", "manager");
    mona = await theirs.newPage();
  });
  test.afterEach(async () => {
    await mona?.context().close();
    await server?.stop();
    rmSync(folder, { recursive: true, force: true });
  });

  async function addJob(customer: string, title: string): Promise<string> {
    const as = mona.context();
    const { id: customerId } = await ask<{ id: string }>(as, "base/addCustomer", {
      name: customer,
    });
    const job = { title, customerId, billing: "actual" };
    return (await ask<{ id: string }>(as, "base/addJob", job)).id;
  }

  test("an approval is only for the job and the customer that were on the page", async ({
    browser,
  }) => {
    const watched = watch(olive);
    const first = await addJob("First Cafe", "First job");
    const second = await addJob("Second Bakery", "Second job");
    const finn = await invite(browser, "Finn Field", "finn@example.com", "field");
    const { id } = await ask<{ id: string }>(finn, "expenses/add", {
      ...{ title: "Drill rental", amountCents: 240_00, day: "2026-03-10", category: "other" },
      ...{ paidWith: "own", jobId: first, charge: true },
    });
    await finn.close();

    await olive.goto(`${SERVER}/#/approvals`);
    await olive
      .getByRole("main")
      .getByRole("link", { name: /Drill rental/ })
      .click();
    await expect(olive.getByRole("main")).toContainText("Charged to First Cafe");

    await mona.goto(`${SERVER}/#/expenses/${id}`);
    await button(mona, "Edit the job and who pays").click();
    await dialogOf(mona).getByRole("combobox").first().selectOption(second);
    await button(dialogOf(mona), "Save").click();
    await expect(said(mona)).toHaveText("Expense saved");

    await button(olive, "Approve").click();
    await expect(refusalOn(olive)).toContainText(STALE);
    await expect(olive.getByRole("main")).toContainText("Charged to Second Bakery");
    await expect(badge(olive)).toHaveText("Waiting");
    // A refused save is an answer of the server too, and the browser notes it as an error.
    expect(watched.problems.filter((problem) => !/status of 409/.test(problem))).toEqual([]);
    watched.problems.length = 0;
    await watched.check();
    await fitsSmallScreens(olive);

    // Now the yes is for what the page shows.
    await button(olive, "Approve").click();
    await expect(badge(olive)).toHaveText("Approved");
  });

  /** An invoice of $1,000.00 as a draft. */
  async function addDraft(): Promise<string> {
    const as = mona.context();
    const { id: customerId } = await ask<{ id: string }>(as, "base/addCustomer", {
      name: "First Cafe",
    });
    const { id } = await ask<{ id: string }>(as, "invoices/addInvoice", {
      ...{ customerId, jobId: null, work: [] },
    });
    const { invoice } = await ask<{ invoice: { version: number } }>(as, "invoices/invoice", { id });
    const line = { description: "Panel work", quantity: 100, unitCents: 1000_00, taxable: false };
    await ask(as, "invoices/saveDraft", {
      ...{ id, version: invoice.version, dueDays: 30, note: "" },
      lines: [{ ...line, workRef: null }],
    });
    return id;
  }

  test("the same payment is not recorded twice, and a second real one can be", async () => {
    const id = await addDraft();
    await mona.goto(`${SERVER}/#/invoices/${id}`);
    await button(mona, "Mark as sent").click();
    await expect(button(mona, "Record a payment")).toBeVisible();
    await olive.goto(`${SERVER}/#/invoices/${id}`);
    for (const page of [olive, mona]) {
      await button(page, "Record a payment").click();
      await dialogOf(page)
        .getByLabel(/^Amount/)
        .fill("300");
      await dialogOf(page)
        .getByLabel(/^Reference/)
        .fill("check 881");
    }
    await button(dialogOf(mona), "Record payment").click();
    await expect(said(mona)).toHaveText("Payment recorded");

    await button(dialogOf(olive), "Record payment").click();
    await expect(refusalOn(olive)).toContainText("Mona Manager: Recorded a payment of $300.00");
    await expect(dialogOf(olive).getByLabel(/^Amount/)).toHaveValue("300");
    await expect(dialogOf(olive).getByLabel(/^Reference/)).toHaveValue("check 881");
    const payments = async () =>
      (await ask<{ payments: unknown[] }>(olive.context(), "invoices/invoice", { id })).payments;
    expect(await payments()).toHaveLength(1);

    await button(dialogOf(olive), "Record payment").click();
    await expect(said(olive)).toHaveText("Payment recorded");
    expect(await payments()).toHaveLength(2);
  });

  /** Mona asks $1,300.00 for it, while Olive still looks at $1,000.00. */
  async function raisePrice(id: string): Promise<void> {
    const as = mona.context();
    const { invoice } = await ask<{ invoice: { version: number } }>(as, "invoices/invoice", { id });
    const line = { description: "Panel work", quantity: 100, unitCents: 1300_00, taxable: false };
    await ask(as, "invoices/saveDraft", {
      ...{ id, version: invoice.version, dueDays: 30, note: "" },
      lines: [{ ...line, workRef: null }],
    });
  }

  async function invoiceNow(id: string) {
    type Found = { invoice: { state: string }; payments: unknown[] };
    const { invoice, payments } = await ask<Found>(olive.context(), "invoices/invoice", { id });
    return { state: invoice.state, payments: payments.length };
  }

  async function expectPriceReview() {
    await expect(refusalOn(olive)).toContainText(
      /^This invoice changed, so review it again before marking it as sent\./,
    );
    await expect(olive.locator(".paper")).toContainText("$1,300.00");
    await expect(button(olive, "Mark as sent")).toBeVisible();
  }

  test("a second press right after a refusal does not send the new price", async () => {
    const send = button(olive, "Mark as sent");
    const went: number[] = [];
    for (const delay of DELAYS) {
      const id = await addDraft();
      await olive.goto(`${SERVER}/#/invoices/${id}`);
      await expect(olive.getByRole("main")).toContainText("$1,000.00");
      await raisePrice(id);
      await pressTwice(send, delay);
      if ((await invoiceNow(id)).state !== "draft") went.push(delay);
      else await expectPriceReview();
    }
    expect(went, "delays at which the second press went through").toEqual([]);

    // The reason and the new price stay, and the button works again without another step.
    await expect(refusalOn(olive)).toContainText("That second press did not count.");
    await expect(olive.getByRole("main")).toContainText("$1,300.00");
    await fitsSmallScreens(olive);
    await send.click();
    await expect(said(olive)).toHaveText("Marked as sent");
  });

  test("the keyboard stays on the button, and holding Enter does not get through", async () => {
    const id = await addDraft();
    await olive.goto(`${SERVER}/#/invoices/${id}`);
    const send = button(olive, "Mark as sent");
    await expect(send).toBeVisible();
    await raisePrice(id);
    await send.focus();
    for (let at = 0; at < 35; at += 1) {
      await olive.keyboard.down("Enter");
      await olive.waitForTimeout(100);
    }
    await olive.keyboard.up("Enter");
    expect((await invoiceNow(id)).state).toBe("draft");
    await expectPriceReview();
    await expect(send).toBeFocused();
    await expect(send).toHaveAttribute("aria-disabled", "true");
    await expect(send).not.toHaveAttribute("aria-disabled", "true");
    await olive.keyboard.press("Enter");
    await expect.poll(async () => (await invoiceNow(id)).state).toBe("sent");
  });

  test("Enter pressed twice does not record a payment that was just recorded", async () => {
    const went: number[] = [];
    for (const delay of DELAYS) {
      const id = await addDraft();
      await mona.goto(`${SERVER}/#/invoices/${id}`);
      await button(mona, "Mark as sent").click();
      await expect(button(mona, "Record a payment")).toBeVisible();
      await olive.goto(`${SERVER}/#/invoices/${id}`);
      for (const page of [olive, mona]) {
        await button(page, "Record a payment").click();
        await dialogOf(page)
          .getByLabel(/^Amount/)
          .fill("400");
        await dialogOf(page)
          .getByLabel(/^Reference/)
          .fill("check 88");
      }
      await button(dialogOf(mona), "Record payment").click();
      await expect(said(mona)).toHaveText("Payment recorded");
      await enterTwice(dialogOf(olive).getByLabel(/^Reference/), delay);
      if ((await invoiceNow(id)).payments !== 1) went.push(delay);
      else await expect(refusalOn(olive)).toContainText("Recorded a payment of $400.00");
    }
    expect(went, "delays at which the second press went through").toEqual([]);
  });

  test("Enter pressed twice in an older form does not replace what someone else saved", async () => {
    const went: number[] = [];
    for (const delay of DELAYS) {
      const id = await addJob("First Cafe", "First job");
      for (const page of [olive, mona]) await page.goto(`${SERVER}/#/jobs/${id}/edit`);
      const title = (page: Page) => page.getByLabel(/^What is the job/);
      await title(mona).fill("Named by Mona");
      await mona.getByRole("main").getByRole("button", { name: /^Save/ }).click();
      await expect(mona.getByRole("heading", { level: 1 })).toContainText("Named by Mona");
      await title(olive).fill("Named by Olive");
      await enterTwice(title(olive), delay);
      const { job } = await ask<{ job: { title: string } }>(olive.context(), "base/job", { id });
      if (job.title !== "Named by Mona") went.push(delay);
      else await expect(refusalOn(olive)).toContainText(STALE);
    }
    expect(went, "delays at which the second press went through").toEqual([]);
  });

  test("a second press right after a refusal does not approve for another customer", async ({
    browser,
  }) => {
    const first = await addJob("First Cafe", "First job");
    const second = await addJob("Second Bakery", "Second job");
    const finn = await invite(browser, "Finn Field", "finn@example.com", "field");
    const went: number[] = [];
    for (const delay of DELAYS) {
      const { id } = await ask<{ id: string }>(finn, "expenses/add", {
        ...{ title: `Drill ${delay}`, amountCents: 240_00, day: "2026-03-10" },
        ...{ category: "other", paidWith: "own", jobId: first, charge: true },
      });
      await olive.goto(`${SERVER}/#/approvals`);
      await aMoment(olive);
      await olive
        .getByRole("main")
        .getByRole("link", { name: new RegExp(`Drill ${delay}\\b`) })
        .click();
      await expect(olive.getByRole("main")).toContainText("Charged to First Cafe");
      const costNow = async () => {
        type Cost = { id: string; state: string; version: number };
        const all = await ask<Cost[]>(mona.context(), "expenses/all");
        const found = all.find((cost) => cost.id === id);
        if (!found) throw new Error("The expense is not in the list");
        return found;
      };
      const { version } = await costNow();
      await ask(mona.context(), "expenses/setCharge", { id, version, jobId: second, charge: true });
      await pressTwice(button(olive.getByRole("main"), "Approve"), delay);
      if ((await costNow()).state !== "waiting") went.push(delay);
      else await expect(refusalOn(olive)).toContainText(STALE);
    }
    await finn.close();
    expect(went, "delays at which the second press went through").toEqual([]);
  });

  test("a draft that someone else changed is not deleted", async () => {
    const id = await addDraft();
    await olive.goto(`${SERVER}/#/invoices/${id}`);
    await button(olive, "Delete draft").click();
    await mona.goto(`${SERVER}/#/invoices/${id}/edit`);
    await mona.getByLabel(/^Message/).fill("An hour of work");
    await button(mona, "Save draft").click();
    await expect(said(mona)).toHaveText("Draft saved");
    await button(dialogOf(olive), "Delete draft").click();
    await expect(refusalOn(olive)).toContainText(STALE);
    await button(dialogOf(olive), "Keep the draft").click();
    await expect(olive.getByRole("main")).toContainText("An hour of work");
  });

  test("an older form does not take back the settings of a module", async ({ browser }) => {
    const otto = await (await invite(browser, "Otto Owner", "otto@example.com", "owner")).newPage();
    for (const page of [olive, otto]) {
      await page.goto(`${SERVER}/#/settings/modules`);
      await button(page, "Pipeline settings").click();
    }
    await dialogOf(olive)
      .getByLabel(/^Quotes stay valid/)
      .fill("45");
    await dialogOf(otto)
      .getByLabel(/^Text at the bottom/)
      .fill("Half is due at the start.");
    await button(dialogOf(otto), "Save").click();
    await expect(dialogOf(otto)).toHaveCount(0);

    await button(dialogOf(olive), "Save").click();
    await expect(refusalOn(olive)).toContainText("Someone else saved the Pipeline settings");
    // What was typed stays, and what Otto wrote is there now.
    await expect(dialogOf(olive).getByLabel(/^Quotes stay valid/)).toHaveValue("45");
    await expect(dialogOf(olive).getByLabel(/^Text at the bottom/)).toHaveValue(
      "Half is due at the start.",
    );
    await button(dialogOf(olive), "Save").click();
    await expect(dialogOf(olive)).toHaveCount(0);
    await otto.context().close();
  });

  test("an older list of what is paid now does not replace a newer one", async ({ browser }) => {
    const otto = await (await invite(browser, "Otto Owner", "otto@example.com", "owner")).newPage();
    for (const page of [olive, otto]) await page.goto(`${SERVER}/#/settings/costs`);
    await olive.locator("main input").nth(0).fill("10");
    await otto.locator("main input").nth(1).fill("77");
    await button(otto, "Save").click();
    await expect(said(otto)).not.toHaveText("");

    await button(olive, "Save").click();
    await expect(refusalOn(olive)).toContainText(STALE);
    await expect(olive.locator("main input").nth(0)).toHaveValue("10");
    await expect(olive.locator("main input").nth(1)).toHaveValue("77.00");
    await fitsSmallScreens(olive);
    await button(olive, "Save").click();
    await expect(said(olive)).not.toHaveText("");
    const costs = await ask<{ rows: { yearlyCents: number }[] }>(olive.context(), "base/costs");
    expect(costs.rows.map(({ yearlyCents }) => yearlyCents).sort()).toEqual([120_00, 924_00]);
    await otto.context().close();
  });

  test("a form is not saved under someone else who signed in in the same browser", async () => {
    await olive.goto(`${SERVER}/#/expenses/new`);
    await olive.getByLabel(/^What was it for/).fill("Bought by Olive");
    await olive.getByLabel(/^Amount/).fill("20");
    // The same browser, so the same session. Another person sits down at another tab.
    const signIn = { email: "mona@example.com", password: PASSWORD };
    await ask(olive.context(), "account/signOut");
    await ask(olive.context(), "account/signIn", signIn);

    await button(olive.getByRole("main"), "Add expense").click();
    await expect(refusalOn(olive)).toContainText("Mona Manager is signed in now");
    await expect(olive.getByLabel(/^What was it for/)).toHaveValue("Bought by Olive");
    const costs = await ask<unknown>(olive.context(), "expenses/all");
    expect(JSON.stringify(costs)).not.toContain("Bought by Olive");
  });

  test("an unanswered save belongs only to the person who sent it, even in a busy tab", async () => {
    const as = olive.context();
    const switchTo = async (email: string) => {
      await ask(as, "account/signOut");
      await ask(as, "account/signIn", { email, password: PASSWORD });
      await olive.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    };
    await olive.goto(`${SERVER}/#/expenses/new`);
    const title = olive.getByLabel(/^What was it for/);
    const save = button(olive, "Add expense");
    await title.fill("Parking");
    await olive.getByLabel(/^Amount/).fill("39.84");
    await olive.route(
      "**/api/expenses/add",
      async (route) => {
        expect((await route.fetch()).ok()).toBe(true);
        await route.abort();
      },
      { times: 1 },
    );
    await save.click();
    await expect(refusalOn(olive)).toContainText("Cannot reach");
    await switchTo("mona@example.com");
    await expect(title).toHaveValue("");
    await expect(olive.locator("body")).not.toContainText("Parking");
    await switchTo("olive@example.com");
    await expect(title).toHaveValue("Parking");
    await expect(refusalOn(olive)).toContainText("may be saved already");
    await save.click();
    await expect(olive.getByRole("heading", { name: "Parking" })).toBeVisible();
    const rows = await ask<{ amountCents: number }[]>(as, "expenses/all");
    expect(rows.map((row) => row.amountCents)).toEqual([3984]);
  });

  async function signInAgain(email: string): Promise<void> {
    await expect(olive.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await olive.getByLabel("Email").fill(email);
    await olive.getByLabel("Password").fill(PASSWORD);
    await button(olive, "Sign in").click();
    await expect(olive.getByRole("heading", { name: "Sign in" })).toBeHidden();
  }

  /** Olive types in a form, and her session ends in another tab before she saves. */
  async function typeThenEnd(): Promise<{ id: string; saved(): Promise<unknown> }> {
    const as = olive.context();
    const { id } = await ask<{ id: string }>(as, "base/addCustomer", { name: "First Cafe" });
    await olive.goto(`${SERVER}/#/customers/${id}/edit`);
    await olive.getByLabel(/^Notes/).fill("Typed by Olive");
    await ask(as, "account/signOut");
    await button(olive.getByRole("main"), "Save").click();
    await expect(olive.getByRole("main")).toContainText("What you typed is kept");
    await fitsSmallScreens(olive);
    return { id, saved: () => ask(mona.context(), "base/customer", { id }) };
  }

  test("what was typed is back after signing in again", async () => {
    const { id, saved } = await typeThenEnd();
    // Meanwhile someone else saves the same record. That must not be lost either.
    const { customer } = (await saved()) as { customer: Record<string, unknown> };
    const { version, name, contact, email, address, notes } = customer;
    const edit = { id, version, name, contact, email, address, notes, phone: "555-0150" };
    await ask(mona.context(), "base/editCustomer", edit);

    await signInAgain("olive@example.com");
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("Typed by Olive");
    await button(olive.getByRole("main"), "Save").click();
    await expect(refusalOn(olive)).toContainText("Mona Manager");
    await expect(olive.getByLabel(/^Phone/)).toHaveValue("555-0150");
    await olive.waitForTimeout(2100);
    await button(olive.getByRole("main"), "Save").click();
    await expect(said(olive)).toHaveText(/\S/);
    expect(JSON.stringify(await saved())).toMatch(/555-0150.*Typed by Olive/);
    // It was saved, so it does not come back a second time.
    await olive.goto(`${SERVER}/#/customers/new`);
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("");
  });

  test("what was typed is back after signing in again in another tab", async () => {
    const { saved } = await typeThenEnd();
    const signIn = { email: "olive@example.com", password: PASSWORD };
    await ask(olive.context(), "account/signIn", signIn);
    // As when she comes back to this tab.
    await olive.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("Typed by Olive");
    await button(olive.getByRole("main"), "Save").click();
    await expect(said(olive)).toHaveText(/\S/);
    expect(JSON.stringify(await saved())).toContain("Typed by Olive");
  });

  test("what was typed is not there for the next person, nor kept in the browser", async () => {
    const { id } = await typeThenEnd();
    const stored = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    expect(await olive.evaluate(stored)).not.toContain("Typed by Olive");
    await signInAgain("mona@example.com");
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("");
    expect(await olive.content()).not.toContain("Typed by Olive");

    // Also not when the first person comes back after that.
    await ask(olive.context(), "account/signOut");
    await olive.getByLabel(/^Notes/).fill("x");
    await button(olive.getByRole("main"), "Save").click();
    await signInAgain("olive@example.com");
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("");
    expect(id).toBeTruthy();
  });

  test("what was left half typed on another page is not there for the next person", async () => {
    await olive.goto(`${SERVER}/#/customers/new`);
    await olive.getByLabel(/^Notes/).fill("Typed by Olive");
    await olive.goto(`${SERVER}/#/jobs`);
    await expect(olive.getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
    await ask(olive.context(), "account/signOut");
    await olive.goto(`${SERVER}/#/customers`);
    await signInAgain("mona@example.com");
    await olive.goto(`${SERVER}/#/customers/new`);
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("");

    // Someone else signs in on another tab while a form is open here.
    await olive.getByLabel(/^Notes/).fill("Typed by Mona");
    await ask(olive.context(), "account/signOut");
    const signIn = { email: "olive@example.com", password: PASSWORD };
    await ask(olive.context(), "account/signIn", signIn);
    await olive.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await olive.goto(`${SERVER}/#/jobs`);
    await expect(olive.getByRole("heading", { name: "Jobs", level: 1 })).toBeVisible();
    await expect(olive.locator("body")).toContainText("Olive Oak");
    await olive.goto(`${SERVER}/#/customers/new`);
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("");
  });

  test("what was typed in a dialog is back when the same person opens it again", async () => {
    const id = await addDraft();
    await olive.goto(`${SERVER}/#/invoices/${id}`);
    await button(olive, "Mark as sent").click();
    await button(olive, "Record a payment").click();
    await dialogOf(olive)
      .getByLabel(/^Reference/)
      .fill("check 881");
    await ask(olive.context(), "account/signOut");
    await button(dialogOf(olive), "Record payment").click();
    await signInAgain("olive@example.com");
    await button(olive, "Record a payment").click();
    await expect(dialogOf(olive).getByLabel(/^Reference/)).toHaveValue("check 881");
  });

  test("the parts someone was entering are back after signing in again", async () => {
    const as = olive.context();
    await ask(as, "base/setModule", { id: "inventory", on: true });
    const part = { unit: "each", warnAt: 0, orderSize: 100, costCents: 100, priceCents: 200 };
    await ask(as, "inventory/addPart", { ...part, name: "Fuse", taxable: true, onHand: 900 });
    await olive.goto(`${SERVER}/#/inventory/use`);
    await olive.reload();
    await olive.getByLabel(/^How many/).fill("7");
    await ask(as, "account/signOut");
    await button(olive, "Add another part").click();
    await olive.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await signInAgain("olive@example.com");
    await expect(olive.getByLabel(/^How many/).first()).toHaveValue("7");
    await expect(olive.getByLabel(/^How many/)).toHaveCount(2);
  });

  test("what differs is shown next to what was typed, and saved when pressed again", async () => {
    const id = await addJob("First Cafe", "First job");
    for (const page of [olive, mona]) await page.goto(`${SERVER}/#/jobs/${id}/edit`);
    await olive.getByLabel(/^What is the job/).fill("Named by Olive");
    await olive.getByLabel(/^Notes/).fill("Long notes");
    await mona.getByLabel(/^What is the job/).fill("Named by Mona");
    await mona.getByRole("main").getByRole("button", { name: /^Save/ }).click();
    await expect(mona.getByRole("heading", { level: 1 })).toContainText("Named by Mona");

    const save = olive.getByRole("main").getByRole("button", { name: /^Save/ });
    await save.click();
    await expect(refusalOn(olive)).toContainText(STALE);
    await expect(olive.getByLabel(/^What is the job/)).toHaveValue("Named by Olive");
    await expect(olive.getByText("Saved now: Named by Mona")).toBeVisible();
    await expect(olive.getByLabel(/^Notes/)).toHaveValue("Long notes");
    await fitsSmallScreens(olive);
    await save.click();
    await expect(olive.getByRole("heading", { level: 1 })).toContainText("Named by Olive");
  });

  type Line = { description: string; quantity: number; unitCents: number; taxable: boolean };
  const lineOf = (description: string, unitCents: number): Line => ({
    ...{ description, quantity: 100, unitCents, taxable: false },
  });

  /** A quote and an invoice draft with one line of $1,000.00, and how Mona changes their lines. */
  const PRICED = {
    async quote() {
      const as = mona.context();
      const { id: customerId } = await ask<{ id: string }>(as, "base/addCustomer", {
        name: "Cafe",
      });
      const people = await ask<{ id: string }[]>(as, "base/choices", { kind: "people" });
      const ownerId = people[0]?.id;
      const { id } = await ask<{ id: string }>(as, "pipeline/addDeal", {
        ...{ title: "New panel", customerId, ownerId, notes: "" },
      });
      const read = async () => {
        type Found = { deal: { version: number; lines: Line[] } };
        return (await ask<Found>(as, "pipeline/deal", { id })).deal;
      };
      const change = async (lines: Line[]) => {
        const { version } = await read();
        const quote = { lines, discountPercent: 0, billing: "fixed" };
        await ask(as, "pipeline/saveQuote", { id, version, ...quote });
      };
      await change([lineOf("Panel work", 1000_00)]);
      return { path: `pipeline/${id}/quote`, read, change };
    },
    async invoice() {
      const as = mona.context();
      const id = await addDraft();
      const read = async () => {
        type Found = { invoice: { version: number; lines: Line[] } };
        return (await ask<Found>(as, "invoices/invoice", { id })).invoice;
      };
      const change = async (lines: Line[]) => {
        const { version } = await read();
        const draft = { lines: lines.map((line) => ({ ...line, workRef: null })), dueDays: 30 };
        await ask(as, "invoices/saveDraft", { id, version, note: "", ...draft });
      };
      return { path: `invoices/${id}/edit`, read, change };
    },
  };

  for (const kind of ["quote", "invoice"] as const) {
    test(`${kind} lines that someone else changed or added are kept`, async () => {
      const { path, read, change } = await PRICED[kind]();
      const inLine = (name: string, line: number) =>
        olive.getByRole("main").getByLabel(`${name}, line ${line}`);
      const save = olive.getByRole("main").getByRole("button", { name: /^Save/ });
      await olive.goto(`${SERVER}/#/${path}`);
      await inLine("Description", 1).fill("Panel work, garage");
      await change([lineOf("Panel work", 1250_00), { ...lineOf("Permit", 80_00), taxable: true }]);

      await save.click();
      await expect(refusalOn(olive)).toContainText(STALE);
      await expect(inLine("Description", 1)).toHaveValue("Panel work, garage");
      await expect(inLine("Unit price", 1)).toHaveValue("1250.00");
      await expect(inLine("Description", 2)).toHaveValue("Permit");
      const savedNow = olive.getByText("Saved now:");
      await expect(savedNow).toContainText("Panel work, 1, $1,250.00, not taxable");
      await expect(savedNow).toContainText("Permit, 1, $80.00, taxable");
      await expect(savedNow).not.toContainText("replaces");
      await fitsSmallScreens(olive);
      await olive.waitForTimeout(2100);
      await save.click();
      await expect(said(olive)).toContainText("saved");
      expect((await read()).lines).toMatchObject([
        lineOf("Panel work, garage", 1250_00),
        { ...lineOf("Permit", 80_00), taxable: true },
      ]);
    });

    test(`the form says it when saving replaces the ${kind} lines`, async () => {
      const { path, read, change } = await PRICED[kind]();
      await olive.goto(`${SERVER}/#/${path}`);
      await olive.getByLabel("Description, line 1").fill("Panel work, garage");
      await change([lineOf("Crane", 700_00), lineOf("Permit", 80_00)]);
      const save = olive.getByRole("main").getByRole("button", { name: /^Save/ });
      await save.click();
      await expect(olive.getByText("Saved now:")).toContainText(
        "Saving replaces all of these lines with yours.",
      );
      await olive.waitForTimeout(2100);
      await save.click();
      await expect(said(olive)).toContainText("saved");
      expect((await read()).lines).toMatchObject([lineOf("Panel work, garage", 1000_00)]);
    });
  }

  test("a payment whose answer was lost is not saved again with corrected text", async () => {
    const id = await addDraft();
    await olive.goto(`${SERVER}/#/invoices/${id}`);
    await button(olive, "Mark as sent").click();
    await button(olive, "Record a payment").click();
    await dialogOf(olive)
      .getByLabel(/^Amount/)
      .fill("300");
    await dialogOf(olive)
      .getByLabel(/^Reference/)
      .fill("chek 881");
    // It reaches the server and is saved, but the answer never comes back.
    await olive.route(
      "**/api/invoices/recordPayment",
      async (route) => {
        await route.fetch();
        await route.abort("connectionreset");
      },
      { times: 1 },
    );
    await button(dialogOf(olive), "Record payment").click();
    await expect(refusalOn(olive)).toContainText("Cannot reach the server");
    await dialogOf(olive)
      .getByLabel(/^Reference/)
      .fill("check 881");
    await button(dialogOf(olive), "Record payment").click();
    await expect(refusalOn(olive)).toContainText("Your first try was saved");
    const { payments } = await ask<{ payments: unknown[] }>(olive.context(), "invoices/invoice", {
      id,
    });
    expect(payments).toHaveLength(1);
  });
});

test.describe("two tabs of the demo", () => {
  let demo: Running;
  test.beforeAll(async () => {
    demo = await startDemo();
  });
  test.afterAll(() => demo?.stop());

  async function twoTabs(page: Page, address: string): Promise<Page> {
    const other = await page.context().newPage();
    for (const tab of [page, other]) await tab.goto(`${DEMO}#/${address}`);
    return other;
  }

  test("the same payment is not recorded twice", async ({ page }) => {
    const watched = watch(page);
    const other = await twoTabs(page, "invoices/library-lamps-bill");
    for (const tab of [page, other]) {
      await button(tab, "Record a payment").click();
      await dialogOf(tab)
        .getByLabel(/^Amount/)
        .fill("300");
    }
    await button(dialogOf(other), "Record payment").click();
    await expect(said(other)).toHaveText("Payment recorded");
    await button(dialogOf(page), "Record payment").click();
    await expect(refusalOn(page)).toContainText("Recorded a payment of $300.00");
    await expect(dialogOf(page).getByLabel(/^Amount/)).toHaveValue("300");
    await watched.check();
    await fitsSmallScreens(page);
  });

  /** Both tabs save at the same moment, each a different record. What each was told, and is kept. */
  async function saveTogether(page: Page, other: Page, round: number) {
    const phone = `555-01${String(round).padStart(2, "0")}`;
    const notes = `Round ${round}`;
    for (const tab of [page, other]) await tab.goto(`${DEMO}#/about`);
    await page.goto(`${DEMO}#/customers/garcia/edit`);
    await other.goto(`${DEMO}#/jobs/novak-breaker/edit`);
    await page.getByLabel(/^Phone/).fill(phone);
    await other.getByLabel(/^Notes/).fill(notes);
    const save = (tab: Page) =>
      tab
        .getByRole("main")
        .getByRole("button", { name: /^Save/ })
        .evaluate((element: HTMLElement) => element.click());
    await Promise.all([save(page), save(other)]);
    await page.waitForTimeout(500);
    const data = await page.evaluate(
      () => JSON.parse(localStorage.getItem("demo-company") ?? "{}").data,
    );
    const row = (table: string, id: string) =>
      data[`sample/${table}`].find((one: { id: string }) => one.id === id);
    const isSaved = async (tab: Page) => (await refusalOn(tab).count()) === 0;
    return [
      { said: await isSaved(page), kept: row("base_customers", "garcia").phone === phone },
      { said: await isSaved(other), kept: row("base_jobs", "novak-breaker").notes === notes },
    ];
  }
  const ROUNDS = Array.from({ length: 10 }, (_, round) => round);

  test("two tabs that save at the same moment both keep what they saved", async ({ page }) => {
    const other = await twoTabs(page, "about");
    for (const round of ROUNDS) {
      const both = { said: true, kept: true };
      expect(await saveTogether(page, other, round), `round ${round}`).toEqual([both, both]);
    }
  });

  test("a browser without locks never says saved for what was lost", async ({ page }) => {
    await page
      .context()
      .addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
    const other = await twoTabs(page, "about");
    for (const round of ROUNDS) {
      for (const { said: wasSaid, kept } of await saveTogether(page, other, round)) {
        expect(kept, `round ${round}`).toBe(wasSaid);
      }
    }
  });

  test("a browser that is full keeps the changes while the page is open, and says so", async ({
    page,
  }) => {
    await page.goto(`${DEMO}#/about`);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new Error("full");
      };
    });
    for (const [label, text] of [
      ["Phone", "555-0150"],
      ["Address", "8 New Road"],
    ]) {
      await page.goto(`${DEMO}#/customers/garcia/edit`);
      await page.getByLabel(new RegExp(`^${label}`)).fill(text ?? "");
      await page.getByRole("main").getByRole("button", { name: /^Save/ }).click();
      await expect(said(page)).not.toHaveText("");
    }
    await expect(page.getByRole("main")).toContainText("555-0150");
    await expect(page.getByRole("main")).toContainText("8 New Road");
    await expect(page.getByRole("region", { name: "Demo" })).toContainText("does not save changes");
  });

  test("a demo that starts over after an update says so once", async ({ page }) => {
    await page.goto(`${DEMO}#/customers/garcia/edit`);
    const bar = page.getByRole("region", { name: "Demo" });
    await expect(bar).toContainText("Demo with a made-up company");
    await page.getByLabel(/^Phone/).fill("555-0150");
    await page.getByRole("main").getByRole("button", { name: /^Save/ }).click();
    await expect(said(page)).not.toHaveText("");
    // As a build with other tables left it.
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("demo-company") ?? "{}");
      localStorage.setItem("demo-company", JSON.stringify({ ...saved, shape: "older" }));
    });
    await page.reload();
    await expect(bar).toContainText(
      "This demo was updated and started over, so what you changed before is gone.",
    );
    await fitsSmallScreens(page);
    await page.reload();
    await expect(bar).toContainText("Demo with a made-up company");
    await expect(bar).not.toContainText("started over");
  });

  test("a second press right after a refusal does not replace the other tab's text", async ({
    page,
  }) => {
    const other = await twoTabs(page, "jobs");
    const address = await page.getByRole("main").locator("a.row").first().getAttribute("href");
    const notes = (tab: Page) => tab.getByLabel(/^Notes/);
    const save = (tab: Page) => tab.getByRole("main").getByRole("button", { name: /^Save/ });
    const went: number[] = [];
    for (const delay of DELAYS) {
      for (const tab of [page, other]) {
        await tab.goto(`${DEMO}#/about`);
        await tab.goto(`${DEMO}${address?.replace(/^.*#/, "#")}/edit`);
      }
      await notes(page).fill(`Older tab ${delay}`);
      await notes(other).fill(`Other tab ${delay}`);
      await save(other).click();
      await expect(said(other)).not.toHaveText("");
      await pressTwice(save(page), delay);
      await other.reload();
      await expect(other.getByRole("main")).toContainText(`tab ${delay}`);
      const text = await other.getByRole("main").innerText();
      if (text.includes(`Older tab ${delay}`)) went.push(delay);
      else await expect(refusalOn(page)).toContainText(STALE);
    }
    expect(went, "delays at which the second press went through").toEqual([]);
  });

  test("a draft that another tab changed is not deleted", async ({ page }) => {
    const other = await twoTabs(page, "invoices/harbor-exit-signs-bill");
    await button(page, "Delete draft").click();
    await other.goto(`${DEMO}#/invoices/harbor-exit-signs-bill/edit`);
    await other.getByLabel(/^Message/).fill("An hour of work");
    await button(other, "Save draft").click();
    await expect(said(other)).toHaveText("Draft saved");
    await button(dialogOf(page), "Delete draft").click();
    await expect(refusalOn(page)).toContainText(STALE);
    await button(dialogOf(page), "Keep the draft").click();
    await expect(page.getByRole("main")).toContainText("An hour of work");
  });

  test("an older form does not take back the settings of a module", async ({ page }) => {
    const other = await twoTabs(page, "settings/modules");
    for (const tab of [page, other]) await button(tab, "Pipeline settings").click();
    await dialogOf(page)
      .getByLabel(/^Quotes stay valid/)
      .fill("45");
    const terms = (tab: Page) => dialogOf(tab).getByLabel(/^Text at the bottom/);
    await terms(other).fill("Written in the other tab");
    await button(dialogOf(other), "Save").click();
    await expect(dialogOf(other)).toHaveCount(0);
    await button(dialogOf(page), "Save").click();
    await expect(refusalOn(page)).toContainText("Nothing was saved");
    await expect(terms(page)).toHaveValue("Written in the other tab");
  });

  test("a form is not saved under someone else who was chosen in another tab", async ({ page }) => {
    const other = await twoTabs(page, "expenses/new");
    await page.getByLabel(/^What was it for/).fill("Paid by Rosa");
    await page.getByLabel(/^Amount/).fill("20");
    await other.getByLabel("View as").selectOption({ label: "Theo Banner, field worker" });
    await expect(page.getByLabel(/^What was it for/)).toHaveValue("Paid by Rosa");
    await button(page.getByRole("main"), "Add expense").click();
    await expect(refusalOn(page)).toContainText("Theo Banner is signed in now");
    await expect(page.getByLabel(/^What was it for/)).toHaveValue("Paid by Rosa");
  });

  test("what is typed stays when another tab sends or deletes it, or turns it off", async ({
    page,
  }) => {
    const message = page.getByLabel(/^Message/);
    const save = button(page, "Save draft");

    const other = await twoTabs(page, "invoices/harbor-exit-signs-bill/edit");
    await message.fill("Long message");
    await other.goto(`${DEMO}#/settings/modules`);
    await other.getByRole("switch", { name: /^Invoices/ }).click();
    await page.waitForTimeout(300);
    await expect(message).toHaveValue("Long message");
    await save.click();
    await expect(refusalOn(page)).toContainText("Invoices is turned off");
    await expect(message).toHaveValue("Long message");
    await aMoment(other);
    await other.getByRole("switch", { name: /^Invoices/ }).click();

    await other.goto(`${DEMO}#/invoices/harbor-exit-signs-bill`);
    await button(other, "Delete draft").click();
    await button(dialogOf(other), "Delete draft").click();
    await expect(said(other)).toHaveText("Draft deleted");
    await page.waitForTimeout(300);
    await save.click();
    await expect(refusalOn(page)).toContainText("This was deleted, so nothing was saved");
    await expect(message).toHaveValue("Long message");
    // Coming back to the tab does not take it away either.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(300);
    await expect(message).toHaveValue("Long message");
  });
});
