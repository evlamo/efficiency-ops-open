/*
 * The rule: an action that touches something that already exists carries what
 * the person had on screen, and is refused when that is no longer true. This
 * walks over all actions of all modules, so a new one cannot forget it.
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Shape } from "../src/core/fields.ts";
import { attempt, exampleInput, operations } from "./operations.ts";
import { sampleAt } from "./support.ts";

const ADDS = "Adds something new, so there is nothing older to overwrite.";

/** Actions without a seen version. Each one needs a reason that holds when two people act at once. */
const NOTHING_SEEN: Record<string, string> = {
  "base.addPerson": ADDS,
  "base.addCustomer": ADDS,
  "base.addJob": ADDS,
  "approvals.ask": ADDS,
  "expenses.add": ADDS,
  "pipeline.addDeal": ADDS,
  "renewals.add": ADDS,
  "scheduling.book": `${ADDS} A person who is already booked is refused.`,
  "time.log": ADDS,
  "inventory.addPart": ADDS,
  "inventory.use": `${ADDS} More than what is left is refused.`,
  "inventory.order": `${ADDS} A second open order for a part is refused.`,
  "inventory.count": "Sends the count that was shown, and is refused when that has changed.",
  "invoices.addInvoice":
    "Makes a draft, which is looked at before it is sent. Work that was billed or changed is refused.",
  "base.setModule": "Says on or off, not switch it. Doing it twice changes nothing.",
  "base.noteSignInLink": "Only writes that a link was made. It changes nothing.",
};

/** The demo has no record in the state that gets as far as the version. */
const TESTED_IN_TOGETHER = [
  "pipeline.askForDiscount",
  "expenses.decide",
  "approvals.withdraw",
  "invoices.addWork",
  "inventory.receive",
];

/** Whether a version is asked for, also inside a list of records. */
const asksForVersion = (shape: Shape): boolean =>
  Object.entries(shape).some(
    ([name, field]) => name === "version" || (field.item && asksForVersion(field.item)),
  );

/** The same input as if the person had seen something that is not there anymore. */
function outOfDate(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(outOfDate);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, part]) => [
      name,
      name === "version" ? 9_999 : outOfDate(part),
    ]),
  );
}

const actions = operations
  .filter(({ isAction }) => isAction)
  .map((action) => ({ ...action, path: `${action.moduleId}.${action.name}` }));

describe("what the person had on screen", () => {
  test("every action sends it, or has a written reason not to", () => {
    const without = actions.filter(({ input }) => !asksForVersion(input)).map(({ path }) => path);
    const listed = Object.keys(NOTHING_SEEN);
    assert.deepEqual(
      without.filter((path) => !listed.includes(path)),
      [],
      "Add version: version() to the input and pass it to change() or get(). See docs/adding-a-module.md.",
    );
    assert.deepEqual(
      listed.filter((path) => !without.includes(path)),
      [],
      "These no longer need a reason.",
    );
  });

  test("no action goes through with a version that is not there", () => {
    const { engine, storage, owner } = sampleAt(new Date("2026-03-10T14:00:00Z"));
    const rows = Object.values(storage.dump()).flat();
    const refusedAsOld = new Set<string>();
    const wanted = actions.filter(({ input }) => asksForVersion(input));
    for (const { moduleId, name, path, input } of wanted) {
      for (const row of rows) {
        // What the record has now, so nothing else about the input is in the way.
        const kept = Object.entries(row).filter(
          ([field, value]) => input[field] && (value || input[field].optional),
        );
        const example = { ...exampleInput(input, row.id), ...Object.fromEntries(kept) };
        const old = outOfDate({ ...example, values: row.settings });
        const answer = attempt(() =>
          engine.run(owner, moduleId, name, old, undefined, undefined, "USD"),
        );
        assert.ok("refusal" in answer, `${path} accepted a version that is not there`);
        if (answer.refusal.about.isStale) refusedAsOld.add(path);
      }
    }
    const never = wanted.map(({ path }) => path).filter((path) => !refusedAsOld.has(path));
    assert.deepEqual(never, TESTED_IN_TOGETHER, "Test the others in together.test.ts.");
  });
});
