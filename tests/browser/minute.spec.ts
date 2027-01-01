/* A page that stays open: it reads again each minute, in no one's way, and that is not use. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, type Page, test } from "@playwright/test";
import { type Running, SERVER, setUp, startServer, watch } from "./running.ts";

const HOUR = 3_600_000;
let folder: string;
let server: Running;

test.beforeEach(async ({ page }) => {
  folder = mkdtempSync(join(tmpdir(), "browser-test-"));
  server = await startServer(folder);
  await page.clock.install();
  await setUp(page, server);
  await page.getByRole("switch", { name: /Pipeline/ }).click();
  await expect(page.getByRole("link", { name: "Pipeline" })).toBeVisible();
});
test.afterEach(async () => {
  await server.stop();
  rmSync(folder, { recursive: true, force: true });
});

/** As someone else would, at another computer. */
async function addElsewhere(page: Page, name: string): Promise<void> {
  const data = { input: { name }, receiptKey: `elsewhere-${name.replaceAll(" ", "-")}` };
  const answer = await page.request.post(`${SERVER}/api/base/addCustomer`, { data });
  expect(answer.status(), await answer.text()).toBe(200);
}

/** Every request to the server from now on, and whether it says that nobody asked for it. */
function requestsOf(page: Page): { name: string; byItself: boolean }[] {
  const found: { name: string; byItself: boolean }[] = [];
  page.on("request", (request) => {
    const name = /\/api\/(.+)$/.exec(request.url())?.[1];
    if (name) found.push({ name, byItself: "x-background" in request.headers() });
  });
  return found;
}

test("what someone else added appears by itself, without moving the page or the focus", async ({
  page,
}) => {
  const watched = watch(page);
  for (let index = 10; index < 40; index += 1) await addElsewhere(page, `Customer ${index}`);
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  const row = page.getByRole("main").getByRole("link", { name: /Customer 30/ });
  await row.focus();
  await row.scrollIntoViewIfNeeded();
  const before = await row.boundingBox();
  await addElsewhere(page, "Aaron Early");
  await addElsewhere(page, "Zoe Late");
  await page.clock.fastForward(75_000);
  await expect(page.getByRole("main").getByText("Zoe Late")).toBeAttached();
  await expect(page.getByRole("main").getByText("Aaron Early")).toBeAttached();
  await expect(row).toBeFocused();
  // One row came in above. The one that was being read has not moved.
  expect(Math.abs(((await row.boundingBox())?.y ?? 0) - (before?.y ?? 0))).toBeLessThan(2);
  await watched.check();
});

test("nothing is read while someone types, has a dialog open or looks at another tab", async ({
  page,
}) => {
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await page.getByRole("link", { name: "Add a customer" }).click();
  await page.getByLabel("Name").pressSequentially("Harbor");
  const requests = requestsOf(page);
  await page.clock.runFor(180_000);
  expect(requests).toEqual([]);
  await expect(page.getByLabel("Name")).toHaveValue("Harbor");
  await expect(page.getByLabel("Name")).toBeFocused();
  await page.getByRole("link", { name: "Cancel" }).click();

  await page.goto(`${SERVER}/#/settings/people`);
  await page.getByRole("button", { name: "Add a person" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  requests.length = 0;
  await page.clock.runFor(180_000);
  expect(requests).toEqual([]);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();

  await page.waitForLoadState("networkidle");
  await page.evaluate(() =>
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }),
  );
  requests.length = 0;
  await page.clock.runFor(180_000);
  expect(requests).toEqual([]);
});

test("it says when it cannot read, and from when the page is", async ({ page }) => {
  const watched = watch(page);
  await addElsewhere(page, "Harbor Cafe");
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page.getByRole("main").getByText("Harbor Cafe")).toBeVisible();
  const behind = page.getByRole("status").filter({ hasText: "Cannot reach the server" });
  await server.stop();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await page.clock.fastForward(75_000);
    await expect(behind).toBeInViewport({ ratio: 1 });
    await expect(behind).toContainText(/What you see is from [A-Z][a-z]+ \d+, \d+:\d\d\s[AP]M\./);
    await expect(page.getByRole("main").getByText("Harbor Cafe")).toBeVisible();
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBe(0);
  }
  // The browser itself writes down each request that failed.
  watched.problems.length = 0;
  await watched.check();

  server = await startServer(folder);
  await behind.getByRole("button", { name: "Try again" }).click();
  await expect(behind).toHaveCount(0);
  await server.stop();
  await page.clock.fastForward(75_000);
  await expect(behind).toBeVisible();
  server = await startServer(folder);
  await page.clock.fastForward(75_000);
  await expect(behind).toHaveCount(0);
});

test("reading by itself is not use, so a page left open still ends after 12 hours", async ({
  page,
}) => {
  const db = new DatabaseSync(join(folder, "company.db"));
  const lastUse = () => Number(db.prepare("SELECT seenAt FROM server_sessions").get()?.seenAt);
  const setLastUse = (ago: number) =>
    db.prepare("UPDATE server_sessions SET seenAt = ?").run(Date.now() - ago);
  const main = page.getByRole("main");
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();

  setLastUse(11 * HOUR);
  const then = lastUse();
  const requests = requestsOf(page);
  await addElsewhere(page, "Harbor Cafe");
  // Adding it was use, in the same session. Take that back.
  setLastUse(11 * HOUR);
  const again = lastUse();
  expect(again).toBeGreaterThanOrEqual(then);
  await page.clock.fastForward(75_000);
  await expect(main.getByText("Harbor Cafe")).toBeVisible();
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.filter(({ byItself }) => !byItself)).toEqual([]);
  expect(lastUse()).toBe(again);

  // A press is use, also right after the page has read by itself.
  await main.getByText("Harbor Cafe").click();
  await expect(page.getByRole("heading", { name: "Harbor Cafe" })).toBeVisible();
  expect(lastUse()).toBeGreaterThan(again + 10 * HOUR);

  setLastUse(12 * HOUR + 60_000);
  await page.clock.fastForward(75_000);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Harbor Cafe")).toHaveCount(0);
  db.close();
});
