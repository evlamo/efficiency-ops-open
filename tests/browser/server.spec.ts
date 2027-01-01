/* The self-hosted version, from the first start on, as its people use it. */
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { PASSWORD, type Running, SERVER, setUp, startServer, watch } from "./running.ts";

let folder: string;
let server: Running;

test.beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "browser-test-"));
  server = await startServer(folder);
});
test.afterEach(async () => {
  await server.stop();
  rmSync(folder, { recursive: true, force: true });
});

test("an own install says nothing about the product or where it came from", async ({
  page,
  request,
}) => {
  const source = await (await request.get(SERVER)).text();
  expect(source).not.toMatch(/description|og:|open source|github/i);
  expect((await request.get(`${SERVER}/preview.png`)).status()).toBe(404);
  await setUp(page, server);
  await expect(page.getByRole("region", { name: "Demo" })).toHaveCount(0);
  await expect(page.getByText(/open source|github|free/i)).toHaveCount(0);
  // Not hidden in the program either.
  const files = readdirSync("dist/server/assets").filter((name) => name.endsWith(".js"));
  for (const name of files) {
    expect(readFileSync(join("dist/server/assets", name), "utf8")).not.toContain(
      "efficiency-ops-open",
    );
  }
});

test("before the first expense, both lists say what to do next", async ({ page }) => {
  const watched = watch(page);
  await setUp(page, server);
  await page.getByRole("switch", { name: /Expenses/ }).click();
  await page.getByRole("link", { name: "Expenses", exact: true }).click();
  const main = page.getByRole("main");
  await expect(main.getByText("No expenses yet. Add the first one.")).toBeVisible();
  await expect(main.getByText("What your team adds shows here too.")).toBeVisible();
  await watched.check();
  await main.getByRole("link", { name: /^Yours/ }).click();
  await expect(main.getByText("Add one and take a photo of the receipt.")).toBeVisible();
  await watched.check();
});

test("an owner sets up the company, invites someone, and both see their own menu", async ({
  page,
  browser,
}) => {
  const watched = watch(page);
  await page.goto(SERVER);
  await expect(page.getByRole("heading", { name: "Set up your company" })).toBeVisible();
  await watched.check();
  await setUp(page, server);
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Pipeline" })).toHaveCount(0);
  for (const name of [/Pipeline/, /Approvals/]) await page.getByRole("switch", { name }).click();
  await expect(menu.getByRole("link", { name: "Pipeline" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Invoices" })).toHaveCount(0);

  await page.getByRole("link", { name: "People" }).click();
  await page.getByRole("button", { name: "Add a person" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Finn Field");
  await dialog.getByLabel("Email").fill("finn@example.com");
  await dialog.getByRole("button", { name: "Add person" }).click();
  await page.getByRole("button", { name: "Sign-in link" }).click();
  const link = await dialog.getByLabel("Link").inputValue();
  await watched.check();

  const theirs = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phone = await theirs.newPage();
  const watchedPhone = watch(phone);
  await phone.goto(link);
  await expect(phone.getByRole("heading", { name: "Welcome, Finn Field" })).toBeVisible();
  await expect(phone).toHaveTitle(/Acme Repairs/);
  await watchedPhone.check();
  await phone.getByLabel("Password").fill("short");
  await phone.getByRole("button", { name: "Save and sign in" }).click();
  await expect(phone.getByLabel("Password")).toHaveAttribute("aria-invalid", "true");
  await phone.getByLabel("Password").fill(PASSWORD);
  await phone.getByRole("button", { name: "Save and sign in" }).click();
  await expect(phone.getByRole("heading", { name: "Today" })).toBeVisible();
  await phone.getByRole("button", { name: "Open the menu" }).click();
  await expect(phone.getByRole("link", { name: "Approvals" })).toBeVisible();
  await expect(phone.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await phone.goto(`${SERVER}/#/settings/people`);
  await expect(phone.getByRole("heading", { name: "Page not found" })).toBeVisible();
  expect(watchedPhone.problems).toEqual([]);

  await phone.goto(link);
  await expect(phone.getByRole("heading", { name: "This link does not work" })).toBeVisible();
  await theirs.close();
});

test("signing out and in again, and a password that is wrong", async ({ page }) => {
  await setUp(page, server);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveTitle("Sign in - Acme Repairs");
  await page.getByLabel("Email").fill("olive@example.com");
  await page.getByLabel("Password").fill("not this one");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("do not match");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByText("No modules are on yet")).toBeVisible();
});

test("a client brand is on every page before signing in", async ({ page, browser }) => {
  await server.stop();
  copyFileSync("tests/browser/logo.png", join(folder, "logo.png"));
  const brand = { name: "Bright Repairs", color: "#0a7d55", logo: "logo.png", tabTitle: "Bright" };
  writeFileSync(join(folder, "brand.json"), JSON.stringify(brand));
  server = await startServer(folder);
  const isBranded = async (on: Page, title: string) => {
    await expect(on.getByRole("heading", { name: title })).toBeVisible();
    await expect(on.getByRole("img", { name: /Bright Repairs|Acme Repairs/ })).toBeVisible();
    await expect(on).toHaveTitle(`${title} - Bright`);
    await expect(on.locator("body")).not.toContainText("Efficiency Ops");
  };
  await page.goto(SERVER);
  await isBranded(page, "Set up your company");
  await expect(page.getByLabel("Company name")).toHaveValue("Bright Repairs");
  await setUp(page, server);
  await page.getByRole("link", { name: "People" }).click();
  await page.getByRole("button", { name: "Add a person" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Finn Field");
  await dialog.getByLabel("Email").fill("finn@example.com");
  await dialog.getByRole("button", { name: "Add person" }).click();
  await page.getByRole("button", { name: "Sign-in link" }).click();
  const link = await dialog.getByLabel("Link").inputValue();
  const theirs = await browser.newContext();
  const invited = await theirs.newPage();
  await invited.goto(link);
  await isBranded(invited, "Welcome, Finn Field");
  await invited.goto(`${SERVER}/#/join/ended`);
  await isBranded(invited, "This link does not work");
  await invited.goto(`${SERVER}/#/`);
  await isBranded(invited, "Sign in");
  await theirs.close();
});

test("a server that is away says so, keeps what was typed, and adds nothing twice", async ({
  page,
}) => {
  await setUp(page, server);
  await page.getByRole("switch", { name: /Pipeline/ }).click();
  await page.getByRole("link", { name: "Customers" }).click();
  await page.getByRole("link", { name: "Add a customer" }).click();
  await page.getByLabel("Name").fill("Harbor Cafe");
  await server.stop();
  const add = page.getByRole("main").getByRole("button", { name: "Add customer" });
  await add.click();
  await expect(page.getByRole("alert")).toContainText("Cannot reach the server");
  await expect(page.getByLabel("Name")).toHaveValue("Harbor Cafe");

  server = await startServer(folder);
  expect(server.output()).not.toContain("Setup code");
  await add.click();
  await expect(page.getByRole("heading", { name: "Harbor Cafe" })).toBeVisible();
  await page.getByRole("link", { name: "Customers" }).first().click();
  await expect(page.getByRole("main").getByText("Harbor Cafe")).toHaveCount(1);
});
