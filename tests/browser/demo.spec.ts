/* The demo as a visitor uses it: the path from a discount to a paid invoice, and the shared parts. */
import { expect, type Page, test } from "@playwright/test";
import { DEMO, type Running, startDemo, watch } from "./running.ts";

let demo: Running;
test.beforeAll(async () => {
  demo = await startDemo();
});
test.afterAll(() => demo?.stop());

const press = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true }).click();
const pressInDialog = (page: Page, name: string) =>
  page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
const said = (page: Page) => page.locator(".said");
const lookAs = (page: Page, name: string) =>
  page.getByLabel("View as").selectOption({ label: name });

test("a discount is approved, the quote won, the job billed and the invoice paid", async ({
  page,
}) => {
  const watched = watch(page);
  await page.goto(DEMO);
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await watched.check();

  await lookAs(page, "Dana Whitlock, office manager");
  await page.goto(`${DEMO}#/pipeline/harbor-hallways`);
  await expect(page.getByText("The discount is waiting for approval")).toBeVisible();
  await lookAs(page, "Rosa Marl, owner");
  await page.getByRole("link", { name: /big discount/ }).click();
  await press(page, "Approve");
  await expect(page.getByRole("main").getByText("Approved", { exact: true }).first()).toBeVisible();

  await page.goto(`${DEMO}#/pipeline/willow-lighting`);
  await press(page, "Mark as sent");
  await press(page, "Mark as won");
  await watched.check();
  await page.getByRole("link", { name: "Open the job" }).click();
  await page
    .getByRole("main")
    .getByRole("link", { name: /invoice/i })
    .first()
    .click();
  await page.getByRole("button", { name: /^Create a draft/ }).click();
  await expect(said(page)).toHaveText("Draft created");
  await press(page, "Mark as sent");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^INV-/);
  await watched.check();
  await press(page, "Record a payment");
  await pressInDialog(page, "Record payment");
  await expect(page.getByRole("main").getByText("Paid", { exact: true }).first()).toBeVisible();
  await watched.check();

  await page.reload();
  await expect(page.getByRole("main").getByText("Paid", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Reset demo" }).click();
  await pressInDialog(page, "Reset demo");
  await page.goto(`${DEMO}#/pipeline/willow-lighting`);
  await expect(page.getByRole("button", { name: "Mark as sent" })).toBeVisible();
});

test("the first screen says what this is, that it is free, and where the code is", async ({
  page,
}) => {
  const watched = watch(page);
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 768 });
    await page.goto(DEMO);
    await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
    const about = page.getByRole("region", { name: "Demo" }).getByText(/^Efficiency Ops is free/);
    await expect(about).toBeInViewport({ ratio: 1 });
    await expect(about).toContainText("open source office software");
    await expect(about).toContainText("made-up company");
    const link = about.getByRole("link", { name: "Get it on GitHub" });
    await expect(link).toHaveAttribute("href", "https://github.com/evlamo/efficiency-ops-open");
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBe(0);
    await watched.check();
  }
});

test("the page source has a title, a description and a picture for a link preview", async ({
  request,
}) => {
  const source = await (await request.get(DEMO)).text();
  const contentOf = (name: string) =>
    new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)"`).exec(source)?.[1] ?? "";
  expect(source).not.toContain("<title>Loading</title>");
  expect(source).toMatch(/<title>Efficiency Ops: [^<]*open source[^<]*<\/title>/);
  expect(contentOf("description")).toContain("open source");
  expect(contentOf("og:title")).toContain("Efficiency Ops");
  expect(contentOf("og:description")).toBe(contentOf("description"));
  // A preview needs a whole address. The file is part of the build.
  const picture = new URL(contentOf("og:image"));
  expect(picture.href).toBe("https://evlamo.github.io/efficiency-ops-open/preview.png");
  const answer = await request.get(`${DEMO}preview.png`);
  expect(answer.headers()["content-type"]).toBe("image/png");
  const file = await answer.body();
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("the page says that it is loading while the program is on its way", async ({ page }) => {
  const watched = watch(page);
  let letThrough = () => {};
  const held = new Promise<void>((resolve) => {
    letThrough = resolve;
  });
  await page.route("**/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(DEMO, { waitUntil: "commit" });
  await expect(page.getByRole("status")).toHaveText("Loading");
  letThrough();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByText("Loading", { exact: true })).toHaveCount(0);
  expect(watched.problems).toEqual([]);
});

test("switching a module off takes it out of the menu, Today and the job", async ({ page }) => {
  await page.goto(DEMO);
  const menu = page.getByRole("navigation", { name: "Main" });
  await page.getByRole("button", { name: "Choose modules" }).click();
  await page
    .getByRole("dialog")
    .getByRole("switch", { name: /Invoices/ })
    .click();
  await pressInDialog(page, "Done");
  await expect(menu.getByRole("link", { name: "Invoices" })).toHaveCount(0);
  await expect(page.getByRole("main").getByText("Invoices", { exact: true })).toHaveCount(0);
  await page.goto(`${DEMO}#/invoices`);
  await expect(page.getByRole("heading", { name: "Invoices is turned off" })).toBeVisible();
});

test("a picture that is still being made ready is not lost", async ({ page }) => {
  await page.addInitScript(() => {
    const read = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (from: ImageBitmapSource) => {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      return read(from);
    };
  });
  await page.goto(`${DEMO}#/settings/company`);
  await page.getByLabel(/^Logo(?! for)/).setInputFiles("tests/browser/logo.png");
  await expect(page.getByText("Preparing the picture")).toBeVisible();
  const save = page.getByRole("button", { name: "Save", exact: true }).first();
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: "nothing was saved" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Logo", exact: true })).toBeVisible();
  await expect(page.getByText("nothing was saved")).toHaveCount(0);
  await save.click();
  await expect(page.locator(".menu .brand img")).toBeVisible();
});

test("saving the company settings saves everything that was typed on the page", async ({
  page,
}) => {
  await page.goto(`${DEMO}#/settings/company`);
  await page.getByLabel(/^Company name/).fill("Harbor Electric");
  await page.getByLabel(/^Phone/).fill("555-0177");
  await page.getByLabel(/^Tax rate/).fill("9");
  await page.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect(said(page)).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel(/^Company name/)).toHaveValue("Harbor Electric");
  await expect(page.getByLabel(/^Phone/)).toHaveValue("555-0177");
  await expect(page.getByLabel(/^Tax rate/)).toHaveValue("9");
});

test("a monthly price below zero or far too high is refused and not counted", async ({ page }) => {
  await page.goto(`${DEMO}#/settings/costs`);
  const first = page.locator("main input").first();
  await first.fill("10");
  await expect(page.locator(".totals dd").first()).toHaveText("$120.00");
  for (const wrong of ["-5", "99999999999"]) {
    await first.fill(wrong);
    await expect(page.locator(".totals dd").first()).toHaveText("$0.00");
    await expect(page.getByText(/^Enter an amount from 0/)).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(first).toBeFocused();
    await expect(said(page)).toHaveText("");
  }
});

test("a dialog looks the same wherever it was opened", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${DEMO}#/settings/people`);
  await page.getByRole("button", { name: "Choose modules" }).click();
  // Text that a style cuts away cannot be hit either.
  const name = page.getByRole("dialog").getByText("Pipeline", { exact: true });
  await name.click();
  await expect(page.getByRole("dialog").getByRole("switch").first()).not.toBeChecked();
  await pressInDialog(page, "Done");
  await page
    .getByRole("button", { name: /^Edit / })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toHaveCSS("text-align", "start");
});

test("a change from another tab does not take away what is being typed", async ({ page }) => {
  await page.goto(`${DEMO}#/settings/company`);
  const other = await page.context().newPage();
  await other.goto(`${DEMO}#/settings/company`);
  const save = (tab: Page) => tab.getByRole("button", { name: "Save", exact: true }).click();
  const [phone, otherPhone] = [page.getByLabel(/^Phone/), other.getByLabel(/^Phone/)];

  // Nothing typed yet: the page follows.
  await otherPhone.fill("555-0111");
  await save(other);
  await expect(phone).toHaveValue("555-0111");

  // Saving twice in a row works, because the form knows its own change.
  await phone.fill("555-0122");
  await save(page);
  await expect(otherPhone).toHaveValue("555-0122");
  await phone.fill("555-0133");
  await save(page);
  await expect(otherPhone).toHaveValue("555-0133");

  // Half typed: it stays, and saving it says that someone else was first.
  await page.getByLabel(/^Tax rate/).fill("9");
  await otherPhone.fill("555-0144");
  await save(other);
  await expect(said(other)).toHaveText("Saved");
  await page.waitForTimeout(300);
  await expect(page.getByLabel(/^Tax rate/)).toHaveValue("9");
  await save(page);
  await expect(
    page.getByRole("alert").filter({ hasText: "This changed while you had it open" }),
  ).toBeVisible();
  await expect(page.getByLabel(/^Tax rate/)).toHaveValue("9");
});

test("a new line takes the cursor at once, not while its price is being typed", async ({
  page,
}) => {
  // A slow moment: whatever waits for the next frame comes late.
  await page.addInitScript(() => {
    window.requestAnimationFrame = (work) => window.setTimeout(() => work(performance.now()), 1000);
  });
  await page.goto(`${DEMO}#/invoices/new?customer=garcia`);
  await page.getByRole("button", { name: /^(Create a draft|Create a blank)/ }).click();
  await expect(said(page)).toHaveText("Draft created");
  const descriptions = page.getByLabel(/^Description, line/);
  await descriptions.first().waitFor();
  const line = (await descriptions.count()) + 1;
  await press(page, "Add a line");
  await expect(descriptions.last()).toBeFocused({ timeout: 500 });
  await page.keyboard.type("Sealant");
  const price = page.getByLabel(`Unit price, line ${line}`);
  await price.focus();
  await page.waitForTimeout(1200);
  await expect(price).toBeFocused();
});

test("another part takes the cursor at once, not while its quantity is being typed", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (work) => window.setTimeout(() => work(performance.now()), 1000);
  });
  await page.goto(`${DEMO}#/inventory/use`);
  const parts = page.getByRole("main").getByLabel("Part", { exact: true });
  await parts.first().waitFor();
  await press(page, "Add another part");
  await expect(parts).toHaveCount(2);
  await expect(parts.last()).toBeFocused({ timeout: 500 });
  const quantity = page
    .getByRole("main")
    .getByLabel(/^How many/)
    .last();
  await quantity.focus();
  await page.waitForTimeout(1200);
  await expect(quantity).toBeFocused();
});

for (const [name, width] of Object.entries({ wide: 1280, phone: 390 })) {
  test(`the message after an action covers nothing of the page, ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${DEMO}#/invoices/new?customer=garcia`);
    await page.getByRole("button", { name: /^(Create a draft|Create a blank)/ }).click();
    await expect(said(page)).toHaveText("Draft created");
    const box = async (selector: string) => await page.locator(selector).boundingBox();
    const [message, main] = [await box(".said"), await box("#page")];
    if (!message || !main) throw new Error("Not on the page");
    const covers = message.x + message.width > main.x && message.y + message.height > main.y;
    expect(covers).toBe(false);
  });
}

test("booking a time that comes twice says which one is meant", async ({ page }) => {
  // The clocks go back on the first Sunday of November.
  const day = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 10, 1));
  day.setUTCDate(1 + ((7 - day.getUTCDay()) % 7));
  const main = page.getByRole("main");
  await page.goto(`${DEMO}#/scheduling/new`);
  await main.getByLabel(/^Day/).fill(day.toISOString().slice(0, 10));
  await main.getByLabel(/^Start/).fill("01:15");
  await main.getByLabel(/^End/).fill("03:00");
  await expect(main).toContainText("1:15 AM comes twice. It means the first time.");
  await main.getByLabel(/^Start/).fill("02:15");
  await expect(main).not.toContainText("twice");
});
