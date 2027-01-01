/*
 * A double click by habit, or Enter twice. The first press redraws the page, so the second one can
 * meet another button at the same place. It must never do a second thing.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { DEMO, type Running, startDemo } from "./running.ts";

let demo: Running;
test.beforeAll(async () => {
  demo = await startDemo();
});
test.afterAll(() => demo?.stop());

const DELAYS = [80, 150, 250, 400];
type Row = Record<string, unknown>;

const inMain = (page: Page, name: string | RegExp) =>
  page.getByRole("main").getByRole("button", { name, exact: true });

const rowsOf = (page: Page, table: string): Promise<Row[]> =>
  page.evaluate((name) => {
    const { data } = JSON.parse(localStorage.getItem("demo-company") ?? "{}");
    return data?.[`sample/${name}`] ?? [];
  }, table);

const rowOf = async (page: Page, table: string, id: string) =>
  (await rowsOf(page, table)).find((row) => row.id === id);

async function openAs(page: Page, name: string, address: string): Promise<void> {
  await page.goto(DEMO);
  await page.getByLabel("View as").selectOption({ label: name });
  // Changing people replaces the page. Do not aim at the previous person's button.
  await expect(page.locator(".menu-foot")).toContainText(name.split(",")[0] ?? name);
  await page.goto(`${DEMO}#/${address}`);
}

/** Two real presses at one place on the screen, whatever stands there the second time. */
async function clickTwice(target: Locator, delay: number): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("The button is not on the page");
  const { mouse } = target.page();
  await mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (const wait of [delay, 400]) {
    await mouse.down();
    await mouse.up();
    await target.page().waitForTimeout(wait);
  }
}

async function enterTwice(target: Locator, delay: number): Promise<void> {
  await target.focus();
  for (const wait of [delay, 400]) {
    await target.page().keyboard.press("Enter");
    await target.page().waitForTimeout(wait);
  }
}

const WAYS = { "a double click": clickTwice, "Enter twice": enterTwice };
const OFFICE = "Dana Whitlock, office manager";
const OWNER = "Rosa Marl, owner";

for (const [way, twice] of Object.entries(WAYS)) {
  for (const delay of DELAYS) {
    test.describe(`${way}, ${delay} ms apart`, () => {
      test("reimburses one person", async ({ page }) => {
        await openAs(page, OFFICE, "expenses/payback");
        const button = inMain(page, /^Mark .* as reimbursed$/);
        const before = await rowsOf(page, "expenses_costs");
        await twice(button.first(), delay);
        const after = await rowsOf(page, "expenses_costs");
        const paid = after.filter(
          (cost) => cost.paidBackOn && !before.find(({ id }) => id === cost.id)?.paidBackOn,
        );
        expect(new Set(paid.map((cost) => cost.personId)).size).toBe(1);
        await expect(button).toHaveCount(1);
      });

      test("approves the hours of one person", async ({ page }) => {
        await openAs(page, OWNER, "time/approve");
        const before = await rowsOf(page, "time_entries");
        await twice(inMain(page, /^Approve /).first(), delay);
        const after = await rowsOf(page, "time_entries");
        const approved = after.filter(
          (entry) =>
            entry.state === "approved" &&
            before.find(({ id }) => id === entry.id)?.state !== "approved",
        );
        expect(new Set(approved.map((entry) => entry.personId)).size).toBe(1);
      });

      test("sends a quote on a phone without winning it", async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await openAs(page, OFFICE, "pipeline/willow-lighting");
        await twice(inMain(page, "Mark as sent"), delay);
        const deal = await rowOf(page, "pipeline_deals", "willow-lighting");
        expect(deal).toMatchObject({ stage: "quoted", jobId: null });
      });

      test("marks a job as done without opening it again", async ({ page }) => {
        await openAs(page, OFFICE, "jobs/novak-breaker");
        await twice(inMain(page, "Mark as done"), delay);
        expect((await rowOf(page, "base_jobs", "novak-breaker"))?.state).toBe("done");
      });
    });
  }
}

test("the second half of a double click on a link does nothing on the next page", async ({
  page,
}) => {
  await openAs(page, OFFICE, "about");
  // A button of the next page, moved to where the link was.
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "#/jobs/novak-breaker";
    link.textContent = "Open it";
    link.style.cssText = "position:fixed;top:0;left:0;z-index:9;padding:20px";
    document.body.append(link);
    link.addEventListener("click", () => {
      const wait = setInterval(() => {
        const done = [...document.querySelectorAll("main button")].find(
          (button) => button.textContent === "Mark as done",
        ) as HTMLElement | undefined;
        if (!done) return;
        clearInterval(wait);
        link.remove();
        done.style.cssText = "position:fixed;top:0;left:0;z-index:9;padding:20px";
      }, 5);
    });
  });
  await clickTwice(page.getByRole("link", { name: "Open it" }), 250);
  await expect(inMain(page, "Mark as done")).toBeVisible();
  expect((await rowOf(page, "base_jobs", "novak-breaker"))?.state).toBe("open");
});

test("two presses that are both meant both count", async ({ page }) => {
  await openAs(page, OFFICE, "pipeline/willow-lighting");
  // On a wide screen the next step stands elsewhere, so it can be pressed at once.
  await inMain(page, "Mark as sent").click();
  await inMain(page, "Mark as won").click();
  await expect(page.getByRole("link", { name: "Open the job" })).toBeVisible();

  // At the same place it counts after a moment.
  await page.goto(`${DEMO}#/expenses/payback`);
  const button = inMain(page, /^Mark .* as reimbursed$/);
  await clickTwice(button.first(), 1200);
  await expect(button).toHaveCount(0);
});

test("a second save counts at once when something was typed in between", async ({ page }) => {
  await openAs(page, OWNER, "settings/company");
  const save = page.getByRole("button", { name: "Save", exact: true }).first();
  const phone = page.getByLabel(/^Phone/);
  for (const number of ["555-0122", "555-0133"]) {
    await phone.fill(number);
    await save.click();
    await expect(page.locator(".said")).toHaveText("Saved");
  }
  await page.waitForTimeout(300);
  await page.reload();
  await expect(phone).toHaveValue("555-0133");
});

test("a quick double press on a button that only shows something else counts twice", async ({
  page,
}) => {
  await openAs(page, OFFICE, "scheduling");
  const later = page.getByRole("main").getByRole("link", { name: /^Next/ });
  const start = page.url();
  await later.click();
  await expect.poll(() => page.url()).not.toBe(start);
  const once = page.url();
  await page.goto(start);
  // The press above is over: without this, the first press below could count as its second half.
  await page.reload();
  const first = await later.getAttribute("href");
  const box = await later.boundingBox();
  if (!box) throw new Error("The link is not on the page");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  // Before the page shows the next week, a second press asks for that same week again.
  await expect(later).not.toHaveAttribute("href", first ?? "", { timeout: 5000 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => page.url()).not.toBe(once);
  expect(page.url()).not.toBe(start);
});
