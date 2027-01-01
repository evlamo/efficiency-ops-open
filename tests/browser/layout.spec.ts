/* Nothing is cut off, covered or broken in a bad place, on phones and wide. */
import { expect, type Page, test } from "@playwright/test";
import { DEMO, type Running, startDemo } from "./running.ts";

let demo: Running;
test.beforeAll(async () => {
  demo = await startDemo();
});
test.afterAll(() => demo?.stop());

const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 360, height: 740 };
const TINY_PHONE = { width: 320, height: 640 };

async function open(page: Page, path: string, size = PHONE) {
  await page.setViewportSize(size);
  await page.goto(`${DEMO}#/${path}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** For each place on the page with these words: on how many lines they are. */
const linesOf = (page: Page, words: string) =>
  page.getByRole("main").evaluate((main, wanted) => {
    const found: number[] = [];
    const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const start = text.data.indexOf(wanted);
      if (start < 0 || !text.parentElement?.checkVisibility()) continue;
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + wanted.length);
      const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
      if (tops.length > 0) found.push(new Set(tops).size);
    }
    return found;
  }, words);

async function expectWhole(page: Page, words: string) {
  await expect.poll(() => linesOf(page, words), words).not.toEqual([]);
  expect(new Set(await linesOf(page, words)), words).toEqual(new Set([1]));
}

test("the demo bar is small, and shows every person in full on a phone", async ({ page }) => {
  await open(page, "", SMALL_PHONE);
  const bar = page.getByRole("region", { name: "Demo" });
  const people = page.getByLabel("View as");
  for (const name of await people.locator("option").allInnerTexts()) {
    await people.selectOption({ label: name });
    const room = await people.evaluate((select, words) => {
      const style = getComputedStyle(select);
      const pen = document.createElement("canvas").getContext("2d");
      if (!pen) throw new Error("Cannot measure text");
      pen.font = style.font;
      const sides = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight);
      return select.clientWidth - sides - pen.measureText(words).width;
    }, name);
    expect(room, name).toBeGreaterThan(-1);
  }
  for (const part of [people, ...(await bar.getByRole("button").all())]) {
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  // Two lines that say what this is, above one row of controls that is less than 52 high.
  const lines = await bar.getByRole("paragraph").boundingBox();
  const height = (await bar.boundingBox())?.height ?? 0;
  expect(lines?.height).toBeLessThan(42);
  expect(height - (lines?.height ?? 0)).toBeLessThan(52);
  await page.setViewportSize({ width: 1280, height: 860 });
  expect((await bar.boundingBox())?.height).toBeLessThan(36);
});

test("on a phone each control of the demo bar can be tapped on 44 pixels, and none is in the way", async ({
  page,
}) => {
  for (const size of [TINY_PHONE, PHONE]) {
    await open(page, "", size);
    const bar = page.getByRole("region", { name: "Demo" });
    const people = page.getByLabel("View as");
    for (const name of await people.locator("option").allInnerTexts()) {
      await people.selectOption({ label: name });
      const boxes: { x: number; y: number; width: number; height: number }[] = [];
      for (const part of [people, ...(await bar.getByRole("button").all())]) {
        const box = await part.boundingBox();
        if (!box) throw new Error("A control is not on the page");
        expect(Math.min(box.width, box.height), `${size.width}`).toBeGreaterThanOrEqual(44);
        boxes.push(box);
      }
      boxes.sort((a, b) => a.x - b.x);
      for (const [index, box] of boxes.entries()) {
        const next = boxes[index + 1];
        if (next) expect(box.x + box.width, name).toBeLessThanOrEqual(next.x);
      }
    }
  }
});

test("one very long word in a name makes no page wider than a small phone", async ({ page }) => {
  const word = "Donaudampfschifffahrtselektrizitaetenhauptbetriebswerk";
  await open(page, "settings/company", TINY_PHONE);
  const main = page.getByRole("main");
  await main.getByLabel(/^Company name/).fill(word);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".said")).toHaveText("Saved");
  await open(page, "customers/garcia/edit", TINY_PHONE);
  await main.getByLabel(/^Name/).fill(word);
  await main.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(word);
  for (const path of [
    ...["", "customers", "customers/garcia", "jobs", "jobs/garcia-heatpump", "scheduling"],
    ...["pipeline", "pipeline/garcia-charger", "invoices", "invoices/garcia-charger-bill"],
    ...["invoices/new?customer=garcia", "time", "time/unbilled", "history", "about", "settings"],
    ...["scheduling/visit-garcia-1", "scheduling/visit-garcia-1/edit", "jobs/garcia-heatpump/edit"],
  ]) {
    await open(page, path, TINY_PHONE);
    await expect(main.locator(".waiting-rows")).toHaveCount(0);
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(extra, path).toBe(0);
  }
});

test("no tab is cut off on a small phone", async ({ page }) => {
  for (const path of ["settings/company", "settings/costs", "expenses", "invoices", "pipeline"]) {
    await open(page, path, TINY_PHONE);
    const tabs = page.locator(".tabs");
    await expect(tabs).toBeVisible();
    expect(await tabs.evaluate((bar) => bar.scrollWidth - bar.clientWidth), path).toBe(0);
  }
});

test("a long part name does not hide how many are left", async ({ page }) => {
  for (const size of [TINY_PHONE, { width: 1280, height: 860 }]) {
    await open(page, "inventory/use?part=part-conduit", size);
    const main = page.getByRole("main");
    await expect(main.getByLabel("Part", { exact: true })).toHaveValue("part-conduit");
    await expect(main.getByLabel(/^How many/)).toHaveAccessibleDescription(/^\d+ left$/);
    await expect(main.getByText(/^\d+ left$/)).toBeInViewport({ ratio: 1 });
  }
});

test("a form opened from a finished job names that job", async ({ page }) => {
  await open(page, "jobs/novak-breaker");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Mark as done" }).click();
  await expect(page.locator(".said")).not.toBeEmpty();
  for (const form of ["time/new", "expenses/new", "inventory/use"]) {
    await open(page, `${form}?job=novak-breaker`);
    const chosen = main.getByLabel(/^Job/).locator("option:checked");
    await expect(chosen, form).toHaveText(/^J-\d+ Find and fix tripping breaker$/);
  }
});

test("the message after an action covers no other part of the top on a phone", async ({ page }) => {
  await open(page, "invoices/new?customer=garcia", SMALL_PHONE);
  await page.getByRole("button", { name: /^(Create a draft|Create a blank)/ }).click();
  const message = page.locator(".said");
  await expect(message).toHaveText("Draft created");
  const said = await message.boundingBox();
  if (!said) throw new Error("There is no message");
  const others = {
    "the demo bar": page.getByRole("region", { name: "Demo" }),
    "the logo": page.locator(".top-bar .brand"),
    "the menu button": page.getByRole("button", { name: "Open the menu" }),
  };
  for (const [name, other] of Object.entries(others)) {
    const box = await other.boundingBox();
    if (!box) throw new Error(`${name} is not on the page`);
    const isBeside = said.x >= box.x + box.width || said.x + said.width <= box.x;
    const isAboveOrUnder = said.y >= box.y + box.height || said.y + said.height <= box.y;
    expect(isBeside || isAboveOrUnder, name).toBe(true);
  }
});

test("a time, a size and a word with a hyphen stay on one line", async ({ page }) => {
  // A Wednesday: the week then has visits on both sides of today.
  await page.clock.setFixedTime("2026-12-30T16:00:00Z");
  await open(page, "scheduling", { width: 1280, height: 860 });
  await expectWhole(page, "walk-in");
  await expectWhole(page, "to 3:00 PM");
  await open(page, "customers/mill", SMALL_PHONE);
  await expectWhole(page, "walk-in");
  await open(page, "jobs/novak-breaker");
  await expectWhole(page, "8:00 AM to 11:00 AM");
  await open(page, "inventory/part-conduit");
  await expectWhole(page, "10 foot piece");
  await open(page, "time/hours-mill-3");
  await expectWhole(page, "walk-in");
  await open(page, "renewals/renew-books", SMALL_PHONE);
  await expectWhole(page, "Last day to cancel");
});

test("a name in a list is only broken when its own amount is in the way", async ({ page }) => {
  for (const [path, name] of [
    ["inventory", "10 foot piece"],
    ["pipeline", "LED lighting for six hallways"],
  ] as const) {
    await open(page, path);
    await expect(page.getByRole("main").getByText(name).first()).toBeVisible();
    const free = await page.locator("a.row:has(.row-end)").evaluateAll((rows) =>
      rows.map((row) => {
        const [name, amount] = [".row-text > strong", ".row-end"].map((part) =>
          row.querySelector(part),
        );
        if (!name || !amount) throw new Error("Not a row with an amount");
        const words = document.createRange();
        words.selectNodeContents(amount);
        return words.getBoundingClientRect().left - name.getBoundingClientRect().right;
      }),
    );
    expect(Math.max(...free), path).toBeLessThan(20);
  }
});

test("a state never takes the room of the words beside it, on a small phone or in large text", async ({
  page,
}) => {
  const session = await page.context().newCDPSession(page);
  await session.send("Page.enable");
  for (const [size, standard] of [
    [TINY_PHONE, 16],
    [PHONE, 24],
    [{ width: 1280, height: 860 }, 24],
  ] as const) {
    await session.send("Page.setFontSizes", { fontSizes: { standard } });
    await open(page, "pipeline", size);
    for (const word of ["Harbor", "Apartments"]) await expectWhole(page, word);
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(await sideways()).toBeLessThanOrEqual(0);
  }
});

test("the heading over a column of numbers ends where the numbers end", async ({ page }) => {
  for (const size of [SMALL_PHONE, PHONE, { width: 1280, height: 860 }]) {
    await open(page, "pipeline/willow-lighting", size);
    const ends = await page.locator("article .table tr > :nth-child(2)").evaluateAll((cells) =>
      cells.map((cell) => {
        const words = document.createRange();
        words.selectNodeContents(cell);
        return words.getBoundingClientRect().right;
      }),
    );
    expect(Math.max(...ends) - Math.min(...ends), `${size.width}`).toBeLessThan(1);
  }
});

test("a draft prints without a number, and a sent one has it on every page", async ({ page }) => {
  // The foot of a printed page cannot be read from here, only the words it is given.
  const foot = () => page.evaluate(() => document.documentElement.style.cssText);
  await open(page, "pipeline/willow-lighting");
  await expect(page.getByRole("article", { name: "Draft quote", exact: true })).toBeVisible();
  await expect(page.getByRole("article").getByText("Number", { exact: true })).toHaveCount(0);
  expect(await foot()).toContain('"Draft quote"');

  await page.getByRole("button", { name: "Mark as sent" }).click();
  const quote = page.getByRole("article", { name: /^Quote Q-\d+$/ });
  await expect(quote.getByText("Number", { exact: true })).toBeVisible();
  expect(await foot()).toContain(`"${await quote.getAttribute("aria-label")}"`);

  await open(page, "invoices");
  expect(await foot()).not.toContain("--paper-name");
  await open(page, "invoices/harbor-exit-signs-bill");
  await expect(page.getByRole("article", { name: "Draft invoice", exact: true })).toBeVisible();
  await expect(page.getByRole("article").getByText("Number", { exact: true })).toHaveCount(0);
});
