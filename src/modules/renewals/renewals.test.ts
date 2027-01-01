import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  allModules,
  BY_ME,
  changedMeanwhile,
  NOT_HERE,
  NOT_HERE_TO_CHANGE,
  sampleAt,
  type TestCompany,
  testCompany,
} from "../../../tests/support.ts";
import { defineModule, defineSchema } from "../../core/contract.ts";
import { id as idField } from "../../core/fields.ts";
import type { Attention, Figure, RecordSummary } from "../../core/links.ts";
import { Refusal, type RefusalKind } from "../../core/refusal.ts";
import type { Role } from "../../core/roles.ts";
import { createMemoryStorage } from "../../core/storage.ts";
import type { ContractFacts } from "./queries.ts";
import type { Contract } from "./schema.ts";

interface Opened {
  contract: ContractFacts;
  passedNote: string | null;
  lateNote: string | null;
  nextRenewsOn: string | null;
  endIfCancelled: string;
}

type Changes = Partial<Pick<Contract, keyof typeof FORM>>;

/** The test company starts on 2026-03-10. This one has to be decided by 2026-03-26. */
const FORM = {
  name: "Bookkeeping software",
  kind: "software" as Contract["kind"],
  costCents: 480_00,
  termMonths: 12,
  renewsOn: "2026-04-09",
  noticeDays: 14,
  autoRenews: true,
  howToCancel: "Log in, then Billing",
};

function open(company: TestCompany, id: string): Opened {
  return company.as("manager", "renewals.contract", { id });
}

function readAll(company: TestCompany): { contracts: ContractFacts[]; yearlyCents: number } {
  return company.as("manager", "renewals.contracts");
}

function historyOf(company: TestCompany, id: string): string[] {
  const lines: { text: string }[] = company.as("owner", "base.history", { ref: `renewals/${id}` });
  return lines.map(({ text }) => text).reverse();
}

test("a contract can run for decades, but not to a year typed as 27", () => {
  const company = testCompany();
  const refused = (fields: Record<string, string>) => (error: unknown) => {
    assert.ok(error instanceof Refusal);
    assert.deepEqual(error.fields, fields);
    return true;
  };
  const words = "Apr 9, 0027. Did you mean 2027?";
  const add = (renewsOn: string): { id: string } =>
    company.as("manager", "renewals.add", { ...FORM, renewsOn });
  assert.throws(() => add("0027-04-09"), refused({ renewsOn: words }));
  const { id } = add("2066-03-10");
  const cancel = { id, version: 1, endsOn: "0027-04-09", reason: "Moved" };
  assert.throws(() => company.as("manager", "renewals.cancel", cancel), refused({ endsOn: words }));
});

function today(company: TestCompany, role: Role = "manager") {
  const result: { attention: Attention[]; figures: { value: Figure[] }[] } = company.as(
    role,
    "base.today",
  );
  return result;
}

function add(company: TestCompany, changes: Changes = {}): string {
  const { id }: { id: string } = company.as("manager", "renewals.add", { ...FORM, ...changes });
  return id;
}

/** Sends the version that is there now, unless the input names another one. */
function act(company: TestCompany, name: string, id: string, input: object = {}): void {
  const { version } = open(company, id).contract;
  company.as("manager", `renewals.${name}`, { id, version, ...input });
}

const keep = (company: TestCompany, id: string, input: object = {}) =>
  act(company, "keep", id, { costCents: FORM.costCents, ...input });
const cancel = (company: TestCompany, id: string, input: object = {}) =>
  act(company, "cancel", id, { endsOn: "2026-04-09", reason: "Not used", ...input });

/** The action is turned down in these words, and nothing at all is saved. */
function assertRefused(
  company: TestCompany,
  work: () => unknown,
  expected: { kind: RefusalKind; message: string; fields?: Record<string, string> },
): void {
  const saved = () =>
    ["renewals_contracts", "base_history"].map((table) => company.storage.list("acme", table));
  const before = saved();
  assert.throws(work, (error) => {
    assert.ok(error instanceof Refusal);
    const { kind, message, fields } = error;
    assert.deepEqual({ kind, message, fields }, { fields: {}, ...expected });
    return true;
  });
  assert.deepEqual(saved(), before);
}

const oldPage = (last: string) => ({ kind: "conflict", message: changedMeanwhile(last) }) as const;
const IS_CANCELLED = {
  kind: "conflict",
  message: "This contract is canceled. Undo the cancellation first.",
} as const;
const invalid = (fields: Record<string, string>) =>
  ({ kind: "invalid", message: "Some fields need another look.", fields }) as const;

describe("adding and editing", () => {
  const PAST = { renewsOn: "Pick the next renewal date, today or later." };
  const LONG = { noticeDays: "The notice period cannot be longer than the term." };

  test("shows the last day to cancel and the cost for a year", () => {
    const company = testCompany();
    const { contract, passedNote } = open(company, add(company));
    assert.equal(contract.cancelBy, "2026-03-26");
    assert.equal(contract.yearlyCents, 480_00);
    assert.equal(contract.dayOfMonth, 9);
    assert.equal(contract.due, true);
    assert.equal(passedNote, null);
  });

  test("takes today, and no day before it", () => {
    const company = testCompany();
    add(company, { renewsOn: "2026-03-10" });
    assertRefused(company, () => add(company, { renewsOn: "2026-03-09" }), invalid(PAST));
  });

  test("takes notice as long as the term, a month being 30 days, and no longer", () => {
    const company = testCompany();
    const id = add(company, { termMonths: 1, noticeDays: 30 });
    const long = { termMonths: 1, noticeDays: 31 };
    assertRefused(company, () => add(company, long), invalid(LONG));
    assertRefused(company, () => act(company, "edit", id, { ...FORM, ...long }), invalid(LONG));
  });

  test("says everything that is wrong at once", () => {
    const company = testCompany();
    const wrong = { renewsOn: "2026-03-09", termMonths: 1, noticeDays: 31 };
    assertRefused(company, () => add(company, wrong), invalid({ ...PAST, ...LONG }));
  });

  test("remembers the 31st through February, until the date itself is changed", () => {
    const company = testCompany();
    const id = add(company, { renewsOn: "2026-08-31", termMonths: 6, noticeDays: 0 });
    company.wait(170);
    keep(company, id); // to August 31, 2027, by way of February 28
    const short = { termMonths: 18, noticeDays: 0 };
    act(company, "edit", id, { ...FORM, ...short, renewsOn: "2027-08-31" });
    company.wait(360);
    keep(company, id);
    assert.equal(open(company, id).contract.renewsOn, "2029-02-28");
    act(company, "edit", id, { ...FORM, ...short, renewsOn: "2029-02-28", name: "New name" });
    assert.equal(open(company, id).contract.dayOfMonth, 31);
    act(company, "edit", id, { ...FORM, ...short, renewsOn: "2029-03-05" });
    assert.equal(open(company, id).contract.dayOfMonth, 5);
  });

  test("lets a passed date stay, and refuses a new one in the past", () => {
    const company = testCompany();
    const id = add(company);
    company.wait(60);
    act(company, "edit", id, { ...FORM, name: "Books" });
    assert.equal(open(company, id).contract.name, "Books");
    const past = { ...FORM, renewsOn: "2026-01-05" };
    assertRefused(company, () => act(company, "edit", id, past), invalid(PAST));
  });

  test("copes with a contract that ends in the last year there is", () => {
    const company = testCompany();
    const id = add(company, { renewsOn: "9999-12-31" });
    const { nextRenewsOn, endIfCancelled: ends } = open(company, id);
    assert.deepEqual([nextRenewsOn, ends], [null, "9999-12-31"]);
    assertRefused(company, () => keep(company, id), {
      kind: "conflict",
      message: "There is nothing to decide yet. The last day to cancel is Dec 17, 9999.",
    });
  });

  test("says that the last day to cancel has passed, from the day after it", () => {
    const company = testCompany();
    const id = add(company);
    company.wait(16);
    assert.equal(open(company, id).lateNote, null);
    company.wait(1);
    const note =
      "The last day to cancel was Mar 26, 2026, so they may charge you for another term.";
    assert.equal(open(company, id).lateNote, note);
  });

  test("writes down that a contract without renewal runs out", () => {
    const company = testCompany();
    const id = add(company, { autoRenews: false });
    assert.deepEqual(historyOf(company, id), ["Added, expires on Apr 9, 2026"]);
  });

  test("writes down what changed", () => {
    const company = testCompany();
    const id = add(company);
    act(company, "edit", id, { ...FORM, name: "Books", termMonths: 1 });
    act(company, "edit", id, { ...FORM, costCents: 540_00, renewsOn: "2026-05-01" });
    assert.deepEqual(historyOf(company, id), [
      "Added, renews on Apr 9, 2026",
      'Changed the details. Name was "Bookkeeping software", is now "Books". ' +
        'Months per term was "12", is now "1"',
      "Changed the details, and the date from Apr 9, 2026 to May 1, 2026. " +
        'Name was "Books", is now "Bookkeeping software". Months per term was "1", is now "12"',
      "Cost per term changed from $480.00 to $540.00",
    ]);
  });
});

describe("keeping", () => {
  test("moves the date, saves the cost and writes down both", () => {
    const company = testCompany();
    const id = add(company);
    assert.equal(open(company, id).nextRenewsOn, "2027-04-09");
    keep(company, id, { costCents: 540_00 });
    const { contract, nextRenewsOn } = open(company, id);
    assert.deepEqual(
      [contract.renewsOn, contract.costCents, contract.due, nextRenewsOn],
      ["2027-04-09", 540_00, false, null],
    );
    assert.deepEqual(historyOf(company, id).slice(1), [
      "Kept until Apr 9, 2027. $540.00 a year",
      "Cost per term changed from $480.00 to $540.00",
    ]);
  });

  test("says nothing about a cost that stayed the same", () => {
    const company = testCompany();
    const id = add(company, { termMonths: 1, noticeDays: 0 });
    keep(company, id);
    assert.deepEqual(historyOf(company, id).slice(1), ["Kept until Apr 9, 2027. $5,760.00 a year"]);
  });

  test("twice with the same version does not jump two years", () => {
    const company = testCompany();
    const id = add(company);
    keep(company, id, { version: 1 });
    const kept = oldPage(`${BY_ME}Kept until Apr 9, 2027. $480.00 a year`);
    assertRefused(company, () => keep(company, id, { version: 1 }), kept);
    assert.equal(open(company, id).contract.renewsOn, "2027-04-09");
  });

  test("the same request sent twice counts once", () => {
    const company = testCompany();
    const input = { id: add(company), version: 1, costCents: 480_00 };
    company.as("manager", "renewals.keep", input, "receipt-1");
    company.as("manager", "renewals.keep", input, "receipt-1");
    assert.equal(historyOf(company, input.id).length, 2);
  });

  test("waits until there is something to decide", () => {
    const company = testCompany();
    const id = add(company, { renewsOn: "2026-05-02" });
    assertRefused(company, () => keep(company, id), {
      kind: "conflict",
      message: "There is nothing to decide yet. The last day to cancel is Apr 18, 2026.",
    });
    company.wait(9);
    keep(company, id);
  });
});

describe("cancelling", () => {
  test("takes it out of the yearly total, and undoing puts it back", () => {
    const company = testCompany();
    const id = add(company);
    add(company, { name: "Calendar", costCents: 89_00, termMonths: 1, noticeDays: 0 });
    assert.equal(readAll(company).yearlyCents, 1548_00);

    cancel(company, id);
    assert.equal(readAll(company).yearlyCents, 1068_00);
    const cancelled = open(company, id).contract;
    assert.deepEqual(
      [cancelled.state, cancelled.endsOn, cancelled.reason, cancelled.due],
      ["cancelled", "2026-04-09", "Not used", false],
    );

    act(company, "undoCancel", id, { reason: "Pressed the wrong one" });
    assert.equal(readAll(company).yearlyCents, 1548_00);
    const { state, endsOn, reason, renewsOn, due } = open(company, id).contract;
    assert.deepEqual(
      [state, endsOn, reason, renewsOn, due],
      ["active", null, "", FORM.renewsOn, true],
    );
    assert.deepEqual(historyOf(company, id).slice(1), [
      "Canceled, ends on Apr 9, 2026: Not used",
      "Undid the cancellation: Pressed the wrong one",
    ]);
  });

  test("is allowed long before there is something to decide", () => {
    const company = testCompany();
    const id = add(company, { renewsOn: "2027-03-01" });
    cancel(company, id, { endsOn: "2027-03-01" });
    assert.equal(open(company, id).contract.state, "cancelled");
  });

  test("ends today or later, and needs a reason", () => {
    const company = testCompany();
    const id = add(company);
    const problem = { endsOn: "Pick today or a later day." };
    assertRefused(company, () => cancel(company, id, { endsOn: "2026-03-09" }), invalid(problem));
    const blank = { reason: "This is required." };
    assertRefused(company, () => cancel(company, id, { reason: " " }), invalid(blank));
    cancel(company, id, { endsOn: "2026-03-10" });
    assertRefused(company, () => act(company, "undoCancel", id, { reason: "" }), invalid(blank));
  });

  test("closes it for changes until it is undone", () => {
    const company = testCompany();
    const id = add(company);
    const undo = () => act(company, "undoCancel", id, { reason: "A mistake" });
    assertRefused(company, undo, { kind: "conflict", message: "This contract is not canceled." });
    cancel(company, id);
    assertRefused(company, () => act(company, "edit", id, FORM), IS_CANCELLED);
    assertRefused(company, () => keep(company, id), IS_CANCELLED);
    assertRefused(company, () => cancel(company, id), IS_CANCELLED);
    undo();
    act(company, "edit", id, FORM);
  });

  test("and every other change is refused when someone else was first", () => {
    const company = testCompany();
    const id = add(company);
    act(company, "edit", id, FORM);
    const old = { version: 1 };
    const edited = oldPage(`${BY_ME}Changed the details`);
    assertRefused(company, () => act(company, "edit", id, { ...FORM, ...old }), edited);
    assertRefused(company, () => cancel(company, id, old), edited);
    cancel(company, id);
    const undo = () => act(company, "undoCancel", id, { reason: "A mistake", ...old });
    assertRefused(company, undo, oldPage(`${BY_ME}Canceled, ends on Apr 9, 2026: Not used`));
  });
});

describe("when nobody decides", () => {
  test("nothing changes by itself, the page says what happened, and both choices work", () => {
    const company = testCompany();
    const kept = add(company);
    const cancelled = add(company, { autoRenews: false });
    company.wait(30); // the renewal date itself
    assert.equal(open(company, kept).passedNote, null);
    company.wait(1);
    assert.equal(open(company, kept).passedNote, "It renewed on Apr 9, 2026");
    assert.equal(open(company, cancelled).passedNote, "It expired on Apr 9, 2026");
    assert.equal(open(company, kept).contract.version, 1);
    assert.equal(open(company, kept).endIfCancelled, "2027-04-09");
    keep(company, kept);
    cancel(company, cancelled, { endsOn: open(company, cancelled).endIfCancelled });
    assert.equal(open(company, cancelled).passedNote, null);
    assert.equal(open(company, kept).contract.renewsOn, "2027-04-09");
  });

  test("keeping one forgotten for two years lands after today", () => {
    const company = testCompany();
    const id = add(company);
    company.wait(760); // 2028-04-08, a day before it would renew again
    keep(company, id);
    assert.equal(open(company, id).contract.renewsOn, "2028-04-09");
  });
});

describe("Today", () => {
  test("shows it from 30 days before the last day to cancel, and in red after it", () => {
    const company = testCompany();
    const id = add(company, { renewsOn: "2026-04-24" }); // the last day is April 10, 31 days away
    assert.deepEqual(today(company).attention, []);
    company.wait(1);
    const item = {
      ref: `renewals/${id}`,
      text: "Keep or cancel Bookkeeping software",
      moduleName: "Renewals",
    };
    const soon = "Last day to cancel is Apr 10, 2026. $480.00 a year";
    assert.deepEqual(today(company).attention, [{ ...item, detail: soon, tone: "warn" }]);
    company.wait(30);
    assert.deepEqual(today(company).attention, [{ ...item, detail: soon, tone: "warn" }]);
    company.wait(1);
    const late = "Last day to cancel was Apr 10, 2026. $480.00 a year";
    assert.deepEqual(today(company).attention, [{ ...item, detail: late, tone: "bad" }]);
    keep(company, id);
    assert.deepEqual(today(company).attention, []);
  });

  test("follows the number of days in the settings", () => {
    const company = testCompany();
    add(company);
    const setDays = (remindDays: number) => {
      const input = { id: "renewals", values: { remindDays } };
      company.as("owner", "base.saveModuleSettings", input);
    };
    setDays(15);
    assert.equal(today(company).attention.length, 0); // 16 days left
    setDays(16);
    assert.equal(today(company).attention.length, 1);
  });

  test("puts the earliest last day first and counts the yearly cost from records", () => {
    const company = testCompany();
    add(company, { name: "Later" });
    add(company, { name: "Sooner", renewsOn: "2026-03-25" });
    cancel(company, add(company, { name: "Canceled" }));
    add(company, { name: "Far away", renewsOn: "2027-01-01" });
    const { attention, figures } = today(company);
    assert.deepEqual(
      attention.map(({ text }) => text),
      ["Keep or cancel Sooner", "Keep or cancel Later"],
    );
    const numbers = figures.flatMap(({ value }) => value).filter(({ path }) => path === "renewals");
    assert.deepEqual(
      numbers.map(({ label, value, kind }) => [label, value, kind]),
      [["Contract costs per year", 1440_00, "money"]],
    );
  });

  test("leaves a contract that ran out out of the yearly cost, but still asks about it", () => {
    const company = testCompany();
    const id = add(company, { autoRenews: false, costCents: 1200_00 });
    add(company, { name: "Goes on by itself" });
    const inFigures = () => {
      const figures = today(company).figures.flatMap(({ value }) => value);
      return figures.find(({ label }) => label === "Contract costs per year")?.value;
    };
    assert.equal(readAll(company).yearlyCents, 1680_00);
    company.wait(30); // Its last day, 2026-04-09: it still runs.
    assert.equal(readAll(company).yearlyCents, 1680_00);
    company.wait(1);
    assert.equal(readAll(company).yearlyCents, 480_00);
    assert.equal(inFigures(), 480_00);
    assert.ok(today(company).attention.some(({ ref }) => ref === `renewals/${id}`));
    keep(company, id, { costCents: 1200_00 });
    assert.equal(readAll(company).yearlyCents, 1680_00);
  });

  test("shows nothing while the module is off, and everything overdue once it is on", () => {
    const company = testCompany({ on: ["renewals"] });
    const id = add(company);
    const turn = (on: boolean) => company.as("owner", "base.setModule", { id: "renewals", on });
    turn(false);
    company.wait(40);
    assert.deepEqual(today(company), { attention: [], figures: [] });
    const again = "An owner can turn it on again in Settings.";
    assert.throws(() => open(company, id), { message: `Renewals is turned off. ${again}` });
    assert.throws(() => company.as("owner", "renewals.keep", { id, version: 1, costCents: 1 }), {
      message: `Renewals is turned off, so nothing was saved. ${again}`,
    });
    turn(true);
    assert.equal(today(company).attention[0]?.tone, "bad");
  });
});

describe("who sees it", () => {
  test("a field worker gets nothing from it", () => {
    const company = testCompany({ on: ["renewals"] });
    const id = add(company);
    const message = "Your role does not allow this.";
    const refused = (name: string, input: object) =>
      assert.throws(() => company.as("field", name, input), { message });
    refused("renewals.contracts", {});
    refused("renewals.contract", { id });
    refused("renewals.keep", { id, version: 1, costCents: 1 });
    assert.deepEqual(today(company, "field"), { attention: [], figures: [] });
    const history = () => company.as("field", "base.history", { ref: `renewals/${id}` });
    assert.throws(history, { message: NOT_HERE });
  });

  test("another module can show it by its ref, but not to a field worker", () => {
    const facts = {
      id: "looker",
      name: "Looker",
      summary: "Stands in for any screen that shows a ref.",
      order: 99,
      uses: [],
      permissions: { see: { label: "See", roles: ["owner", "manager", "field"] } },
      settings: {},
      tables: {},
    } as const;
    const schema = defineSchema(facts);
    const look = schema.query({
      permission: "see",
      input: { ref: idField("Record") },
      run: (ctx, { ref }) => ctx.collect.describe(ref),
    });
    const looker = defineModule({ schema, queries: { look }, actions: {} });
    const company = testCompany({ modules: [...allModules, looker] });
    const id = add(company);
    const ref = `renewals/${id}`;
    const seenBy = (role: Role): RecordSummary | null => company.as(role, "looker.look", { ref });
    const summary = { ref, title: FORM.name, amountCents: 480_00 };
    const active = { ...summary, state: "Active", tone: "good", day: "2026-03-26" };
    assert.deepEqual(seenBy("manager"), active);
    assert.equal(seenBy("field"), null);
    cancel(company, id);
    const cancelled = { ...summary, state: "Canceled", tone: "neutral", day: "2026-04-09" };
    assert.deepEqual(seenBy("manager"), cancelled);
    company.as("owner", "base.setModule", { id: "renewals", on: false });
    assert.equal(seenBy("manager"), null);
  });

  test("a second company sees none of it", () => {
    const storage = createMemoryStorage();
    const id = add(testCompany({ storage }));
    const other = testCompany({ storage, companyId: "other" });
    assert.deepEqual(readAll(other), { contracts: [], yearlyCents: 0 });
    assert.throws(() => open(other, id), { message: NOT_HERE });
    const input = { id, version: 1, endsOn: "2026-04-09", reason: "x" };
    const cancelIt = () => other.as("owner", "renewals.cancel", input);
    assert.throws(cancelIt, { message: NOT_HERE_TO_CHANGE });
    assert.deepEqual(today(other).attention, []);
  });
});

describe("the sample", () => {
  const read = (now: Date) => {
    const { engine, owner } = sampleAt(now);
    const run = (name: string, input: object = {}) =>
      engine.run(owner, "renewals", name, input, undefined, undefined, "USD") as never;
    const all: { contracts: ContractFacts[]; yearlyCents: number } = run("contracts");
    return { run, all };
  };

  test("has two to decide and $42,168.00 a year, whatever the day of the week", () => {
    for (let offset = 0; offset < 14; offset += 1) {
      const { all } = read(
        new Date(new Date("2028-02-22T15:00:00Z").getTime() + offset * 86_400_000),
      );
      const due = all.contracts.filter((one) => one.due).map((one) => one.id);
      assert.deepEqual(due.sort(), ["renew-books", "renew-calendar"], `day ${offset}`);
      assert.equal(all.yearlyCents, 42_168_00);
    }
  });

  test("ends as the design says, and the cancelled plan can be undone", () => {
    const { run, all } = read(new Date("2026-03-11T15:00:00Z")); // a Wednesday
    assert.deepEqual(
      all.contracts.map(({ id, cancelBy: lastDay, state }) => [id, lastDay, state]),
      [
        ["renew-books", "2026-03-21", "active"],
        ["renew-phones", "2026-03-21", "cancelled"],
        ["renew-calendar", "2026-03-23", "active"],
        ["renew-vans", "2026-04-25", "active"],
        ["renew-liability", "2026-04-30", "active"],
        ["renew-shop", "2026-06-29", "active"],
        ["renew-alarm", "2027-03-21", "active"],
      ],
    );
    run("undoCancel", { id: "renew-phones", version: 2, reason: "We need it after all" });
    const { contract }: Opened = run("contract", { id: "renew-phones" });
    assert.deepEqual([contract.due, contract.renewsOn], [true, "2026-04-20"]);
  });

  test("gives what docs/try/renewals.md promises", () => {
    const now = new Date("2026-03-11T15:00:00Z");
    const { engine } = sampleAt(now);
    const dana = { companyId: "sample", personId: "dana" };
    const run = (name: string, input: object = {}) => {
      const [moduleId = "", operation = ""] = name.split(".");
      return engine.run(dana, moduleId, operation, input, undefined, undefined, "USD") as never;
    };
    const mine = () => {
      const { attention }: { attention: Attention[] } = run("base.today");
      return attention.map(({ text }) => text).filter((text) => text.startsWith("Keep or cancel"));
    };
    const total = () => {
      const { yearlyCents }: { yearlyCents: number } = run("renewals.contracts");
      return yearlyCents;
    };
    assert.deepEqual(mine(), [
      "Keep or cancel Bookkeeping software",
      "Keep or cancel Old calendar app",
    ]);
    const { endIfCancelled: endsOn }: Opened = run("renewals.contract", { id: "renew-calendar" });
    const reason = "We use this now";
    run("renewals.cancel", { id: "renew-calendar", version: 1, endsOn, reason });
    assert.equal(total(), 41_100_00);
    run("renewals.keep", { id: "renew-books", version: 1, costCents: 560_00 });
    assert.deepEqual(mine(), []);
    const plan = { name: "My plan", termMonths: 1, renewsOn: "2026-03-16", noticeDays: 0 };
    run("renewals.add", { ...FORM, ...plan });
    assert.deepEqual(mine(), ["Keep or cancel My plan"]);
    run("renewals.undoCancel", { id: "renew-phones", version: 2, reason });
    assert.deepEqual(mine(), ["Keep or cancel My plan", "Keep or cancel Second phone plan"]);
  });
});
