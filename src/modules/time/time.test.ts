import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { justRead } from "../../../tests/just-read.ts";
import {
  allModules,
  BY_ME,
  changedMeanwhile,
  NOT_HERE,
  NOT_HERE_TO_CHANGE,
  sampleAt,
  storages,
  testCompany,
} from "../../../tests/support.ts";
import { defineModule, defineSchema, type Person } from "../../core/contract.ts";
import { DECIDED_ALONE } from "../../core/deciding.ts";
import { id as idField, text } from "../../core/fields.ts";
import type {
  Attention,
  BillableLine,
  Figure,
  GuideStep,
  RecordSummary,
  Related,
  Visit,
} from "../../core/links.ts";
import { Refusal, type RefusalKind } from "../../core/refusal.ts";
import type { Role } from "../../core/roles.ts";
import { createMemoryStorage } from "../../core/storage.ts";
import type { Entry } from "./schema.ts";

const TODAY = "2026-03-10"; // a Tuesday
const YESTERDAY = "2026-03-09";
const LOOK_AGAIN = "Some fields need another look.";

type View = Pick<Entry, "id" | "version" | "hours" | "day" | "state" | "note" | "reason"> & {
  status: { state: string };
  isMine: boolean;
  billed: boolean;
  whyNotChange: string | null;
};

interface Week {
  personName: string;
  from: string;
  hours: number;
  days: { day: string; hours: number; entries: View[] }[];
  sentBack: View[];
}

interface Unbilled {
  hours: number;
  amountCents: number;
  hoursWithoutRate: number;
  withoutQuote: { jobId: string; hours: number }[];
  customers: {
    customerName: string;
    hours: number;
    amountCents: number;
    jobs: { jobId: string; hours: number; amountCents: number; entries: View[] }[];
  }[];
}

interface Waiting {
  personName: string;
  from: string;
  hours: number;
  entries: (View & {
    charge: boolean;
    fixedPrice: boolean;
    whyNotApprove: string | null;
    isAlone: boolean;
  })[];
}

interface Office {
  billing: { rateCents: number; amountCents: number } | null;
  approvedByName: string;
  whyNotCorrect: string | null;
  aloneToCorrect: boolean;
  invoice: RecordSummary | null;
}

interface Today {
  attention: (Attention & { moduleName: string })[];
  figures: { moduleId: string; value: Figure[] }[];
}

interface Expected {
  kind: RefusalKind;
  message: string;
  fields?: Record<string, string>;
}

const EVERYONE = { see: { label: "See", roles: ["owner", "manager", "field"] } } as const;
const STAND_IN = { summary: "A stand-in for these tests.", uses: [], settings: {}, tables: {} };

/** Answers with the visits a test puts in the list. */
function schedulingWith(visits: (Visit & { personId: string })[]) {
  return defineModule({
    schema: defineSchema({
      ...STAND_IN,
      id: "scheduling",
      name: "Scheduling",
      order: 20,
      permissions: EVERYONE,
    }),
    queries: {},
    actions: {},
    offers: {
      visits: (_ctx, personId: string, day: string) =>
        visits.filter((visit) => visit.personId === personId && visit.day === day),
    },
  });
}

const invoicesSchema = defineSchema({
  ...STAND_IN,
  id: "invoices",
  name: "Invoices",
  order: 60,
  permissions: EVERYONE,
});

/** What the stand-in for Invoices shows on each job. */
const billed = new Map<string, string>();

/** Takes work in and lets it go, the way a draft invoice does. */
const invoices = defineModule({
  schema: invoicesSchema,
  queries: {
    offered: invoicesSchema.query({
      permission: "see",
      input: { customerId: idField("Customer") },
      run: (ctx, input) => ctx.collect.billable(input.customerId).flatMap(({ value }) => value),
    }),
    about: invoicesSchema.query({
      permission: "see",
      input: { customerId: idField("Customer") },
      run: (ctx, input) => ctx.collect.related(input),
    }),
  },
  actions: {
    take: invoicesSchema.action({
      permission: "see",
      input: { ref: idField("Work"), holder: idField("Invoice") },
      run(ctx, { ref, holder }) {
        ctx.claims.take(ref, holder);
        ctx.history(holder, "Took work in");
      },
    }),
    release: invoicesSchema.action({
      permission: "see",
      input: { holder: idField("Invoice") },
      run(ctx, { holder }) {
        ctx.claims.release(holder);
        ctx.history(holder, "Let work go");
      },
    }),
    /** A fixed-price job that came from a deal, so there is a quote that bills it. */
    win: invoicesSchema.action({
      permission: "see",
      input: { customerId: idField("Customer") },
      run: (ctx, { customerId }) => ({
        id: ctx.base.addJob({
          ...{ title: "Fix the lights", customerId, billing: "fixed", notes: "" },
          sourceRef: "pipeline/won",
        }).id,
      }),
    }),
    /** An invoice for a job with a line somebody typed in. */
    bill: invoicesSchema.action({
      permission: "see",
      input: { jobId: idField("Job"), state: text("State") },
      run(ctx, { jobId, state }) {
        billed.set(jobId, state);
        ctx.history(`jobs/${jobId}`, "Billed");
      },
    }),
  },
  offers: {
    hasPriceOf: (_ctx, jobId: string) => billed.has(jobId) && billed.get(jobId) !== "Void",
  },
  lists: {
    related(_ctx, to) {
      const state = "jobId" in to ? billed.get(to.jobId) : undefined;
      if (!state) return { records: [] };
      return { records: [{ ref: "invoices/1", title: "INV-1", state, tone: "neutral" }] };
    },
    describe: (_ctx, id) => ({
      ref: `invoices/${id}`,
      title: "INV-1",
      state: "Draft",
      tone: "neutral",
    }),
  },
});

const isStandIn = (id: string) => id === "scheduling" || id === "invoices";

/** The test company with a second person in the office and in the field, and one job. */
function shop() {
  const storage = createMemoryStorage();
  const visits: (Visit & { personId: string })[] = [];
  const real = allModules.filter(({ schema }) => !isStandIn(schema.id));
  const company = testCompany({ storage, modules: [...real, schedulingWith(visits), invoices] });
  const addPerson = (role: Role, name: string): string => {
    const input = { name, role, email: `${name.toLowerCase()}@example.com` };
    const { id }: { id: string } = company.as("owner", "base.addPerson", input);
    return id;
  };
  const people: { id: string; role: Role }[] = company.as("owner", "base.people");
  const idOf = (role: Role) => people.find((person) => person.role === role)?.id ?? "";
  const ids: Record<string, string> = {
    owner: company.owner.personId,
    manager: idOf("manager"),
    field: idOf("field"),
    manager2: addPerson("manager", "Max"),
    field2: addPerson("field", "Fay"),
  };

  function run<T = void>(who: string, operation: string, input: object = {}): T {
    const [moduleId = "", name = ""] = operation.split(".");
    const person = { companyId: "acme", personId: ids[who] ?? "" };
    const seen = justRead(company, operation, input);
    return company.engine.run(person, moduleId, name, seen, undefined, undefined, "USD") as T;
  }
  function addJob(changes: object = {}): string {
    const input = { title: "Fix the lights", customerId: company.customerId, billing: "actual" };
    return run<{ id: string }>("manager", "base.addJob", { ...input, ...changes }).id;
  }
  /** A fixed-price job with a quote behind it. */
  const win = () =>
    run<{ id: string }>("owner", "invoices.win", { customerId: company.customerId }).id;
  const jobId = addJob();
  const log = (who: string, changes: object = {}) =>
    run<{ id: string }>(who, "time.log", { jobId, day: TODAY, hours: 400, ...changes }).id;
  const read = (id: string) => run<{ entry: View }>("owner", "time.entry", { id }).entry;
  const at = (id: string) => ({ id, version: read(id).version });
  const edit = (who: string, id: string, changes: object = {}) =>
    run(who, "time.edit", { ...at(id), jobId, day: TODAY, hours: 400, ...changes });
  const historyOf = (ref: string) =>
    run<{ text: string }[]>("owner", "base.history", { ref }).map(({ text }) => text);

  const approve = (who: string, entryIds: string[], charge = true) =>
    run(who, "time.approve", { entries: entryIds.map((id) => ({ ...at(id), charge })) });
  const setRate = (hourlyRateCents: number, taxHours = false) =>
    run("owner", "base.saveModuleSettings", {
      id: "time",
      values: { hourlyRateCents, taxHours },
    });
  /** Takes away someone's access, the way an owner does when a person leaves. */
  const leave = (who: string) => {
    const person = run<(Person & { version: number })[]>("owner", "base.people").find(
      ({ id }) => id === ids[who],
    );
    assert.ok(person);
    const { id, version, name, role, email } = person;
    run("owner", "base.editPerson", { id, version, name, role, email, active: false });
  };
  const turn = (id: string, on: boolean) => run("owner", "base.setModule", { id, on });
  const unbilled = () => run<Unbilled>("manager", "time.unbilled");
  const offered = (customerId = company.customerId) =>
    run<BillableLine[]>("owner", "invoices.offered", { customerId });
  const take = (id: string, holder = "invoices/1") =>
    run("owner", "invoices.take", { ref: `time/${id}`, holder });
  const today = (who: string) => run<Today>(who, "base.today");

  /** Every saved record. Reading a table for the first time leaves an empty one, which is no change. */
  const saved = () =>
    JSON.stringify(Object.entries(storage.dump()).filter(([, rows]) => rows.length > 0));

  /** The refusal has these exact words, and nothing at all was saved. */
  function refuses(act: () => unknown, expected: Expected): void {
    const before = saved();
    assert.throws(act, (error) => {
      assert.ok(error instanceof Refusal, String(error));
      const { kind, message, fields } = error;
      assert.deepEqual({ kind, message, fields }, { fields: {}, ...expected });
      return true;
    });
    assert.ok(saved() === before, "something was saved");
  }

  return {
    ...company,
    ...{ ids, jobId, visits, run, addJob, win, log, read, at, edit, approve, historyOf, refuses },
    ...{ setRate, leave, turn, unbilled, offered, take, today },
  };
}

const GONE: Expected = { kind: "missing", message: NOT_HERE };
const GONE_TO_CHANGE: Expected = { kind: "missing", message: NOT_HERE_TO_CHANGE };

describe("logging hours", () => {
  test("takes quarter hours, for yourself when nobody is named", () => {
    const { log, read, ids, run, historyOf } = shop();
    const id = log("field", { hours: 750, note: "Pulled new cable" });
    const { hours, state, note } = read(id);
    assert.deepEqual([hours, state, note], [750, "waiting", "Pulled new cable"]);
    assert.deepEqual(historyOf(`time/${id}`), ["Logged 7.5 hours for Finn Field"]);
    log("manager", { personId: ids.field2, hours: 25 });
    assert.equal(run<Week>("field2", "time.week", { of: TODAY }).hours, 25);
  });

  test("refuses anything that is not a quarter hour, nothing, and more than a day", () => {
    const { log, refuses } = shop();
    const hours = (words: string): Expected => ({
      kind: "invalid",
      message: LOOK_AGAIN,
      fields: { hours: words },
    });
    for (const wrong of [760, 110, 33]) {
      refuses(() => log("field", { hours: wrong }), hours("Use quarter hours, like 1.25 or 1.5."));
    }
    refuses(() => log("field", { hours: 0 }), hours("Must be at least 0.25."));
    refuses(() => log("field", { hours: 2425 }), hours("Must be at most 24."));
    refuses(() => log("field", { hours: 7.5 }), hours("Enter a number."));
    log("field", { hours: 2400 });
  });

  test("never lets one person's day go over 24 hours, by a new entry or by an edit", () => {
    const { log, edit, refuses, addJob } = shop();
    const over: Expected = {
      kind: "invalid",
      message: LOOK_AGAIN,
      fields: { hours: "That adds up to 25.5 hours on Tue, Mar 10. A day has only 24." },
    };
    const anotherJob = addJob();
    log("field", { hours: 1600 });
    refuses(() => log("field", { hours: 950, jobId: anotherJob }), over);
    const second = log("field", { hours: 800 });
    refuses(() => edit("field", second, { hours: 950 }), over);
    edit("field", second, { hours: 775 });
    log("field", { hours: 950, day: YESTERDAY });
    log("field2", { hours: 2400 });
  });

  test("refuses a day after today, and allows any day before it", () => {
    const { log, edit, refuses } = shop();
    const future: Expected = {
      kind: "invalid",
      message: LOOK_AGAIN,
      fields: { day: "Pick today or an earlier day." },
    };
    refuses(() => log("field", { day: "2026-03-11" }), future);
    const id = log("field", { day: "2026-01-05" });
    refuses(() => edit("field", id, { day: "2026-03-11" }), future);
  });

  test("takes hours of long ago, and no year typed as 26", () => {
    const { log, edit, refuses } = shop();
    const words = "Mar 9, 0026. Did you mean 2026?";
    const wrong: Expected = { kind: "invalid", message: LOOK_AGAIN, fields: { day: words } };
    refuses(() => log("field", { day: "0026-03-09" }), wrong);
    const id = log("field", { day: "2025-01-10" });
    refuses(() => edit("field", id, { day: "0026-03-09" }), wrong);
  });

  test("says what is missing in the form", () => {
    const { run, refuses } = shop();
    const fields = { jobId: "Pick one.", day: "This is required.", hours: "This is required." };
    refuses(() => run("field", "time.log"), { kind: "invalid", message: LOOK_AGAIN, fields });
  });

  test("refuses a cancelled job, and takes a finished one", () => {
    const { run, log, edit, jobId, addJob, refuses } = shop();
    const id = log("field");
    run("manager", "base.setJobState", { id: jobId, state: "cancelled" });
    const cancelled: Expected = {
      kind: "conflict",
      message: "This job was canceled, so you cannot log hours on it.",
    };
    refuses(() => log("field"), cancelled);
    refuses(() => edit("field", id), cancelled);
    edit("field", id, { jobId: addJob() });
    run("manager", "base.setJobState", { id: jobId, state: "done" });
    log("field");
  });

  test("keeps field workers to their own hours", () => {
    const { log, ids, refuses } = shop();
    const own: Expected = { kind: "forbidden", message: "You can only log your own hours." };
    refuses(() => log("field", { personId: ids.field2 }), own);
    refuses(() => log("field", { personId: "nobody" }), own);
    log("field", { personId: ids.field });
  });

  test("refuses hours for a person who has no access any more", () => {
    const { run, log, ids, refuses } = shop();
    const id = log("field2");
    const person = { id: ids.field2, version: 1, name: "Fay", role: "field" };
    run("owner", "base.editPerson", { ...person, email: "fay@example.com", active: false });
    refuses(() => log("manager", { personId: ids.field2 }), {
      kind: "invalid",
      message: LOOK_AGAIN,
      fields: { personId: "This person no longer has access." },
    });
    run("manager", "time.remove", { id, version: 1 });
  });
});

describe("changing hours that wait", () => {
  test("says in the history what was changed", () => {
    const { log, edit, addJob, historyOf } = shop();
    const id = log("field", { hours: 900 });
    edit("field", id, { hours: 500 });
    edit("field", id, { hours: 500, day: YESTERDAY, jobId: addJob(), note: "New lamp" });
    edit("field", id, { hours: 100, day: YESTERDAY, note: "New lamp" });
    edit("field", id, { hours: 100, day: YESTERDAY, note: "New lamp" });
    assert.deepEqual(historyOf(`time/${id}`), [
      "Saved again without changes",
      "Changed 5 hours to 1, J-102 to J-101",
      "Changed Tue, Mar 10 to Mon, Mar 9, J-101 to J-102, what was done",
      "Changed 9 hours to 5",
      "Logged 9 hours for Finn Field",
    ]);
  });

  test("removes them, and the job keeps a line about it", () => {
    const { log, run, at, jobId, historyOf, refuses } = shop();
    const id = log("field", { hours: 100 });
    run("field", "time.remove", at(id));
    refuses(() => run("field", "time.entry", { id }), GONE);
    assert.equal(
      historyOf(`jobs/${jobId}`)[0],
      "Removed 1 hour logged for Finn Field on Tue, Mar 10",
    );
  });

  test("refuses to change or remove a version the person has not seen", () => {
    const { log, run, edit, jobId, refuses } = shop();
    const id = log("field");
    edit("manager", id, { hours: 300 });
    const edited = late("Mina Manager: Changed 4 hours to 3");
    const old = { id, version: 1 };
    refuses(() => run("field", "time.edit", { ...old, jobId, day: TODAY, hours: 500 }), edited);
    refuses(() => run("field", "time.remove", old), edited);
  });

  test("makes another field worker's hours look as if they were not there", () => {
    const { log, run, edit, at, refuses } = shop();
    const id = log("field");
    const seen = at(id);
    refuses(() => edit("field2", id), GONE_TO_CHANGE);
    refuses(() => run("field2", "time.remove", seen), GONE_TO_CHANGE);
    refuses(() => run("field2", "time.entry", { id }), GONE);
    refuses(() => run("field2", "base.history", { ref: `time/${id}` }), GONE);
  });
});

describe("a week", () => {
  test("starts on Monday and adds up each day", () => {
    const { log, run } = shop();
    log("field", { day: "2026-03-08", hours: 100 }); // the Sunday before
    log("field", { day: YESTERDAY, hours: 325 });
    log("field", { hours: 150 });
    log("field", { hours: 200 });
    log("field2", { hours: 800 });
    const week = run<Week>("field", "time.week", { of: TODAY });
    assert.deepEqual([week.from, week.hours, week.days.length], [YESTERDAY, 675, 7]);
    assert.deepEqual(
      week.days.map(({ hours }) => hours),
      [325, 350, 0, 0, 0, 0, 0],
    );
    assert.equal(run<Week>("field", "time.week", { of: "2026-03-08" }).hours, 100);
  });

  test("is always their own for a field worker, and anyone's for the office", () => {
    const { log, run, ids } = shop();
    log("field");
    const asked = { of: TODAY, personId: ids.field };
    const nosy = run<Week>("field2", "time.week", asked);
    assert.deepEqual([nosy.personName, nosy.hours], ["Fay", 0]);
    assert.equal(run<Week>("manager", "time.week", asked).hours, 400);
    assert.equal(run<Week>("manager", "time.week", { of: TODAY }).personName, "Mina Manager");
  });
});

const forbidden = (message: string): Expected => ({ kind: "forbidden", message });
const conflict = (message: string): Expected => ({ kind: "conflict", message });
const OWN = forbidden("Someone else has to approve your own hours.");
const TYPED = forbidden("You entered these hours, so someone else has to approve them.");
const APPROVED = conflict("These hours are approved. Ask the office to reopen them first.");
const NOT_WAITING = conflict(
  "Some of these hours are no longer waiting. Check the list and try again.",
);
const BILLED = conflict(
  "This is on an invoice, so it cannot change. Void or delete that invoice first.",
);
const NO_ROLE = forbidden("Your role does not allow this.");
const late = (last: string) => conflict(changedMeanwhile(last));

describe("approving", () => {
  test("copies the rate, says who approved, and keeps money out of the history", () => {
    const { log, run, approve, setRate, read, historyOf } = shop();
    setRate(9500);
    const id = log("field", { hours: 750 });
    approve("manager", [id]);
    assert.equal(read(id).status.state, "Approved");
    const { office } = run<{ office: Office }>("manager", "time.entry", { id });
    assert.deepEqual(
      [office.billing, office.approvedByName],
      [{ rateCents: 9500, amountCents: 71_250 }, "Mina Manager"],
    );
    assert.deepEqual(historyOf(`time/${id}`), [
      "Approved, charged to the customer",
      "Logged 7.5 hours for Finn Field",
    ]);
  });

  test("is never for your own hours, whoever you are", () => {
    const { log, approve, refuses, read } = shop();
    for (const [who, other] of [
      ["manager", "owner"],
      ["owner", "manager"],
    ] as const) {
      const id = log(who);
      refuses(() => approve(who, [id]), OWN);
      approve(other, [id]);
      assert.equal(read(id).state, "approved");
    }
    const id = log("field");
    refuses(() => approve("field", [id]), NO_ROLE);
    refuses(() => approve("field2", [id]), NO_ROLE);
  });

  test("is not for your own hours that someone else typed in", () => {
    const { log, approve, refuses, ids } = shop();
    const id = log("manager2", { personId: ids.manager });
    refuses(() => approve("manager", [id]), OWN);
    refuses(() => approve("manager2", [id]), TYPED);
    approve("owner", [id]);
  });

  test("is not for hours you typed in or last changed for someone else", () => {
    const { log, edit, approve, refuses, ids } = shop();
    const typed = log("manager", { personId: ids.field });
    refuses(() => approve("manager", [typed]), TYPED);
    approve("manager2", [typed]);
    const changed = log("field");
    edit("manager", changed, { hours: 800 });
    refuses(() => approve("manager", [changed]), TYPED);
    edit("field", changed, { hours: 700 });
    approve("manager", [changed]);
  });

  test("lets you send back or reopen hours you typed in for someone else", () => {
    const { log, run, at, approve, read, ids } = shop();
    const id = log("manager", { personId: ids.field });
    run("manager", "time.sendBack", { ...at(id), reason: "Which job?" });
    assert.equal(read(id).state, "sentBack");
    const other = log("manager", { personId: ids.field });
    approve("owner", [other]);
    run("manager", "time.reopen", { ...at(other), reason: "Wrong day" });
    assert.equal(read(other).state, "waiting");
  });

  test("is all or nothing", () => {
    const { log, edit, run, at, approve, refuses, read } = shop();
    const [first, second] = [log("field"), log("field", { day: YESTERDAY })];
    const own = log("manager");
    const seen = [first, second].map((id) => ({ ...at(id), charge: true }));
    edit("field", second, { hours: 900, day: YESTERDAY });
    const edited = late("Finn Field: Changed 4 hours to 9");
    refuses(() => run("manager", "time.approve", { entries: seen }), edited);
    refuses(() => approve("manager", [first, own]), OWN);
    refuses(() => approve("manager", [first, first]), NOT_WAITING);
    refuses(() => approve("manager", [first, "nothing"]), GONE);
    assert.equal(read(first).state, "waiting");
    approve("manager", [first]);
    assert.equal(read(second).state, "waiting");
  });

  test("needs hours that wait, and at least one of them", () => {
    const { log, approve, run, at, refuses } = shop();
    const id = log("field");
    run("manager", "time.sendBack", { ...at(id), reason: "Which floor?" });
    refuses(() => approve("manager", [id]), NOT_WAITING);
    const again = log("field");
    approve("manager", [again]);
    refuses(() => approve("manager2", [again]), NOT_WAITING);
    assert.throws(() => approve("manager", []), Refusal);
  });

  test("works without a rate, and says so on the unbilled list", () => {
    const { log, approve, unbilled, offered, setRate } = shop();
    approve("manager", [log("field")]);
    assert.deepEqual([unbilled().hours, unbilled().hoursWithoutRate], [400, 400]);
    assert.deepEqual(offered(), []);
    setRate(8000);
    assert.deepEqual([unbilled().amountCents, unbilled().hoursWithoutRate], [32_000, 0]);
    assert.equal(offered()[0]?.unitCents, 8000);
  });

  test("counts only the hours without a rate when others have one", () => {
    const { log, approve, unbilled, setRate } = shop();
    setRate(8000);
    approve("manager", [log("field")]);
    setRate(0);
    approve("manager", [log("field2", { hours: 150 })]);
    const { hours, amountCents, hoursWithoutRate } = unbilled();
    assert.deepEqual([hours, amountCents, hoursWithoutRate], [550, 32_000, 150]);
  });
});

describe("when nobody else could decide", () => {
  const waitingFor = (list: Waiting[], id: string) =>
    list.flatMap(({ entries }) => entries).find((entry) => entry.id === id);
  const reason = "Wrong day";

  test("you may decide about your own hours, and the history says so", () => {
    const { log, run, at, approve, leave, historyOf, today, refuses } = shop();
    const id = log("owner");
    leave("manager");
    refuses(() => approve("owner", [id]), OWN);
    assert.equal(today("owner").attention.length, 0);
    assert.equal(waitingFor(run("owner", "time.waiting"), id)?.isAlone, false);

    leave("manager2");
    const seen = waitingFor(run("owner", "time.waiting"), id);
    assert.deepEqual([seen?.whyNotApprove, seen?.isAlone], [null, true]);
    assert.equal(today("owner").attention[0]?.text, "Approve Olive Owner's hours");
    approve("owner", [id]);
    const { office } = run<{ office: Office }>("owner", "time.entry", { id });
    assert.deepEqual([office.whyNotCorrect, office.aloneToCorrect], [null, true]);
    run("owner", "time.reopen", { ...at(id), reason });
    run("owner", "time.sendBack", { ...at(id), reason });
    assert.deepEqual(historyOf(`time/${id}`).slice(0, 3), [
      `Sent back: ${reason}. ${DECIDED_ALONE}`,
      `Reopened: ${reason}. ${DECIDED_ALONE}`,
      `Approved, charged to the customer. ${DECIDED_ALONE}`,
    ]);
  });

  test("you may approve hours you typed in, and a field worker is no way out", () => {
    const { log, run, approve, leave, historyOf, ids, refuses } = shop();
    const id = log("owner", { personId: ids.field });
    leave("manager");
    refuses(() => approve("owner", [id]), TYPED);
    leave("manager2");
    refuses(() => approve("field2", [id]), NO_ROLE);
    approve("owner", [id], false);
    assert.equal(
      historyOf(`time/${id}`)[0],
      `Approved, not charged to the customer. ${DECIDED_ALONE}`,
    );
    const { office } = run<{ office: Office }>("owner", "time.entry", { id });
    assert.equal(office.aloneToCorrect, false);
  });

  test("the person who worked the hours does not count as someone else", () => {
    const { log, approve, leave, historyOf, ids, refuses } = shop();
    const id = log("owner", { personId: ids.manager });
    refuses(() => approve("owner", [id]), TYPED);
    leave("manager2");
    refuses(() => approve("manager", [id]), OWN);
    approve("owner", [id]);
    assert.ok(historyOf(`time/${id}`)[0]?.endsWith(DECIDED_ALONE));
  });

  test("ordinary approvals say nothing about it", () => {
    const { log, approve, leave, historyOf } = shop();
    leave("manager");
    leave("manager2");
    const id = log("field");
    approve("owner", [id]);
    assert.equal(historyOf(`time/${id}`)[0], "Approved, charged to the customer");
  });
});

test("an entry says whether it can still change, and why not", () => {
  const { log, approve, run, take } = shop();
  const id = log("field");
  const seen = () => {
    const { entry } = run<{ entry: View }>("field", "time.entry", { id });
    return [entry.whyNotChange, entry.billed];
  };
  assert.deepEqual(seen(), [null, false]);
  approve("manager", [id]);
  assert.deepEqual(seen(), [APPROVED.message, false]);
  take(id);
  assert.deepEqual(seen(), [BILLED.message, true]);
});

describe("approved hours", () => {
  test("cannot be edited or removed by anyone, until the office reopens them", () => {
    const { log, edit, run, at, approve, refuses, read, historyOf } = shop();
    const id = log("field");
    approve("manager", [id]);
    for (const who of ["field", "manager", "manager2", "owner"]) {
      refuses(() => edit(who, id, { hours: 800 }), APPROVED);
      refuses(() => run(who, "time.remove", at(id)), APPROVED);
    }
    refuses(() => run("field", "time.reopen", { ...at(id), reason: "Mine" }), NO_ROLE);
    run("manager", "time.reopen", { ...at(id), reason: "Wrong day" });
    assert.deepEqual([read(id).state, read(id).reason], ["waiting", "Wrong day"]);
    assert.equal(historyOf(`time/${id}`)[0], "Reopened: Wrong day");
    edit("field", id, { hours: 300 });
    assert.deepEqual([read(id).state, read(id).hours, read(id).reason], ["waiting", 300, ""]);
  });

  test("lose their rate when reopened, and get the newest one next time", () => {
    const { log, run, at, approve, setRate, unbilled } = shop();
    setRate(9500);
    const id = log("field", { hours: 100 });
    approve("manager", [id]);
    setRate(12_000);
    run("manager", "time.reopen", { ...at(id), reason: "Look again" });
    approve("manager", [id]);
    assert.equal(unbilled().amountCents, 12_000);
  });

  test("keep the rate of the day they were approved", () => {
    const { log, approve, setRate, unbilled, offered } = shop();
    setRate(9500);
    approve("manager", [log("field", { hours: 100, day: YESTERDAY })]);
    setRate(12_000);
    approve("manager", [log("field", { hours: 100 })]);
    assert.equal(unbilled().amountCents, 21_500);
    assert.deepEqual(
      offered().map(({ unitCents }) => unitCents),
      [9500, 12_000],
    );
  });

  test("are sent back or reopened by someone else, at the version that person saw", () => {
    const { log, run, at, edit, approve, refuses } = shop();
    const id = log("manager");
    const reason = "Please check";
    refuses(() => run("manager", "time.sendBack", { ...at(id), reason }), OWN);
    approve("owner", [id]);
    refuses(() => run("manager", "time.reopen", { ...at(id), reason }), OWN);
    refuses(() => run("owner", "time.sendBack", { ...at(id), reason }), NOT_WAITING);
    const approved = late(`${BY_ME}Approved, charged to the customer`);
    refuses(() => run("owner", "time.reopen", { id, version: 1, reason }), approved);

    const other = log("field");
    const seen = at(other);
    edit("field", other, { hours: 500 });
    const edited = late("Finn Field: Changed 4 hours to 5");
    refuses(() => run("manager", "time.sendBack", { ...seen, reason }), edited);
    refuses(
      () => run("manager", "time.reopen", { ...at(other), reason }),
      conflict("These hours are not approved."),
    );
    const blank: Expected = {
      kind: "invalid",
      message: LOOK_AGAIN,
      fields: { reason: "This is required." },
    };
    refuses(() => run("manager", "time.sendBack", { ...at(other), reason: " " }), blank);
    refuses(() => run("owner", "time.reopen", { ...at(id), reason: "" }), blank);
  });
});

test("sent back hours wait again after an edit", () => {
  const { log, run, at, edit, read, today, historyOf } = shop();
  const id = log("field", { hours: 900, day: "2026-02-10" });
  run("manager", "time.sendBack", { ...at(id), reason: "It was five" });
  const { sentBack } = run<Week>("field", "time.week", { of: TODAY });
  assert.deepEqual(
    sentBack.map(({ hours, reason, status }) => [hours, reason, status.state]),
    [[900, "It was five", "Sent back"]],
  );
  assert.equal(historyOf(`time/${id}`)[0], "Sent back: It was five");
  const [item] = today("field").attention.filter(({ ref }) => ref === `time/${id}`);
  assert.deepEqual(
    [item?.text, item?.detail],
    ["Check your 9 hours on Tue, Feb 10", "It was five"],
  );
  edit("field", id, { hours: 500, day: "2026-02-10" });
  assert.deepEqual([read(id).state, read(id).reason], ["waiting", ""]);
  assert.equal(today("field").attention.length, 0);
});

describe("billing", () => {
  test("offers each approved hour once, with everything an invoice needs", () => {
    const { log, approve, setRate, offered, jobId } = shop();
    setRate(9500, true);
    const noted = log("field", { hours: 750, note: "New breaker" });
    const plain = log("field", { hours: 25, day: YESTERDAY });
    log("field2");
    assert.deepEqual(offered(), []);
    approve("manager", [noted, plain]);
    const line = { jobId, unitCents: 9500, taxable: true, coveredByQuote: true };
    assert.deepEqual(offered(), [
      {
        ...line,
        ref: `time/${noted}`,
        description: "Tue, Mar 10: New breaker",
        day: TODAY,
        quantity: 750,
      },
      {
        ...line,
        ref: `time/${plain}`,
        description: "Mon, Mar 9: Labor",
        day: YESTERDAY,
        quantity: 25,
      },
    ]);
  });

  test("never offers or counts hours that are on an invoice, and locks them", () => {
    const shopNow = shop();
    const { log, run, at, edit, approve, setRate, unbilled, offered, take, refuses } = shopNow;
    setRate(9500);
    const id = log("field");
    approve("manager", [id]);
    take(id);
    assert.deepEqual([offered(), unbilled().hours, unbilled().customers], [[], 0, []]);
    refuses(
      () => take(id, "invoices/2"),
      conflict("Some of this work is already on another invoice."),
    );
    const reopen = () => run("manager", "time.reopen", { ...at(id), reason: "Again" });
    refuses(reopen, BILLED);
    refuses(() => edit("field", id, { hours: 800 }), BILLED);
    refuses(() => run("manager", "time.remove", at(id)), BILLED);
    refuses(() => approve("manager", [id]), NOT_WAITING);
    const { entry, office } = run<{ entry: View; office: Office }>("owner", "time.entry", { id });
    assert.deepEqual([entry.status.state, office.invoice?.title], ["On an invoice", "INV-1"]);

    shopNow.turn("invoices", false);
    refuses(reopen, BILLED);
    assert.equal(unbilled().hours, 0);
    assert.equal(run<{ office: Office }>("owner", "time.entry", { id }).office.invoice, null);

    shopNow.turn("invoices", true);
    run("owner", "invoices.release", { holder: "invoices/1" });
    assert.deepEqual([offered().length, unbilled().hours], [1, 400]);
    reopen();
    assert.deepEqual([offered().length, unbilled().hours], [0, 0]);
  });

  test("leaves out hours on a fixed-price job and hours that are not charged", () => {
    const { log, approve, setRate, unbilled, offered, win, read, historyOf, run } = shop();
    setRate(9500);
    const fixed = log("field", { jobId: win() });
    const free = log("field", { day: YESTERDAY });
    const [group] = run<Waiting[]>("manager", "time.waiting").filter(
      ({ from }) => from === YESTERDAY,
    );
    assert.deepEqual(
      group?.entries.map(({ fixedPrice, charge }) => [fixedPrice, charge]),
      [
        [false, true],
        [true, true],
      ],
    );
    approve("manager", [fixed]);
    approve("manager", [free], false);
    assert.deepEqual([offered(), unbilled().hours], [[], 0]);
    assert.equal(read(fixed).status.state, "Covered by the quote");
    assert.equal(read(free).status.state, "Not charged");
    assert.equal(historyOf(`time/${fixed}`)[0], "Approved, covered by the quote");
    assert.equal(historyOf(`time/${free}`)[0], "Approved, not charged to the customer");
    for (const id of [fixed, free, log("field")]) {
      assert.equal(run<{ office: Office }>("manager", "time.entry", { id }).office.billing, null);
    }
  });

  test("says it when a fixed-price job has no quote that bills its hours", () => {
    const { log, approve, setRate, unbilled, offered, addJob, win, read, historyOf, run } = shop();
    setRate(9500);
    const jobId = addJob({ billing: "fixed" });
    const id = log("field", { jobId });
    approve("manager", [id, log("field", { jobId: win() })]);
    assert.equal(read(id).status.state, "Fixed price");
    assert.equal(historyOf(`time/${id}`)[0], "Approved, part of a fixed price");
    const { hours, withoutQuote } = unbilled();
    assert.deepEqual([offered(), hours], [[], 0]);
    assert.deepEqual(
      withoutQuote.map((job) => [job.jobId, job.hours]),
      [[jobId, 400]],
    );

    run("manager", "invoices.bill", { jobId, state: "Draft" });
    assert.deepEqual(unbilled().withoutQuote, []);
    run("manager", "invoices.bill", { jobId, state: "Void" });
    assert.equal(unbilled().withoutQuote.length, 1);
  });

  test("keeps approved hours in sight when their job changes to a fixed price", () => {
    const { log, approve, setRate, unbilled, jobId, run, customerId } = shop();
    setRate(9500);
    approve("manager", [log("field")]);
    assert.equal(unbilled().hours, 400);
    const { job } = run<{ job: { version: number } }>("manager", "base.job", { id: jobId });
    const changes = { title: "Fix the lights", customerId, billing: "fixed", notes: "" };
    run("manager", "base.editJob", { id: jobId, version: job.version, ...changes });
    const { hours, withoutQuote } = unbilled();
    assert.deepEqual([hours, withoutQuote.map((left) => left.hours)], [0, [400]]);
  });

  test("does not take an invoice for earlier hours as the bill for a fixed price", () => {
    const { as, customerId } = testCompany({ modules: allModules });
    const values = { hourlyRateCents: 9500, taxHours: false };
    as("owner", "base.saveModuleSettings", { id: "time", values });
    const job = { title: "Fix the lights", customerId, billing: "actual", notes: "" };
    const { id: jobId }: { id: string } = as("manager", "base.addJob", job);
    const log = (day: string): string => {
      const input = { personId: null, jobId, day, hours: 400, note: "" };
      return (as("field", "time.log", input) as { id: string }).id;
    };
    const billed = log(YESTERDAY);
    const entries = [billed, log(TODAY)].map((id) => ({ id, version: 1, charge: true }));
    as("manager", "time.approve", { entries });
    const work = [{ ref: `time/${billed}` }];
    const { id }: { id: string } = as("manager", "invoices.addInvoice", {
      ...{ customerId, jobId, work },
    });
    as("manager", "invoices.sendInvoice", { id, version: 1 });
    as("manager", "base.editJob", { ...job, id: jobId, version: 1, billing: "fixed" });
    const { withoutQuote }: Unbilled = as("manager", "time.unbilled");
    assert.deepEqual(
      withoutQuote.map((left) => left.hours),
      [400],
    );
  });

  test("does not take an invoice for extras alone as the bill for a fixed price", () => {
    const { as, customerId } = testCompany({ modules: allModules });
    const job: { id: string } = as("manager", "base.addJob", {
      ...{ title: "Fix the lights", customerId, billing: "fixed", notes: "" },
    });
    const hours = { personId: null, jobId: job.id, day: TODAY, hours: 400, note: "" };
    const entry: { id: string } = as("field", "time.log", hours);
    as("manager", "time.approve", { entries: [{ id: entry.id, version: 1, charge: true }] });
    const cost: { id: string } = as("manager", "expenses.add", {
      ...{ receipt: "", title: "Lift", paidTo: "", day: TODAY, amountCents: 80_00 },
      ...{ paidWith: "company", jobId: job.id, charge: true },
    });
    const left = () => {
      const { withoutQuote }: Unbilled = as("manager", "time.unbilled");
      return withoutQuote.length;
    };
    const work = [{ ref: `expenses/${cost.id}` }];
    const { id }: { id: string } = as("manager", "invoices.addInvoice", {
      ...{ customerId, jobId: job.id, work },
    });
    assert.equal(left(), 1);

    const { invoice }: { invoice: { version: number; lines: object[] } } = as(
      "manager",
      "invoices.invoice",
      { id },
    );
    const price = { description: "Fix the lights, as agreed", quantity: 100, unitCents: 900_00 };
    const lines = [...invoice.lines, { ...price, taxable: true, workRef: null, jobId: null }].map(
      ({ taxPercent: _, ...line }: { taxPercent?: unknown }) => line,
    );
    const draft = { id, version: invoice.version, lines, dueDays: 14, note: "" };
    as("manager", "invoices.saveDraft", draft);
    assert.equal(left(), 0);
  });

  test("adds up by customer and then by job", () => {
    const { log, approve, setRate, unbilled, addJob, run, jobId, offered } = shop();
    setRate(10_000);
    const { id: customerId } = run<{ id: string }>("owner", "base.addCustomer", { name: "Second" });
    const second = addJob();
    const theirs = addJob({ customerId });
    const entries = [
      log("field", { hours: 100 }),
      log("field2", { hours: 200 }),
      log("field", { hours: 300, jobId: second }),
      log("field", { hours: 50, jobId: theirs }),
    ];
    approve("manager", entries);
    const { hours, amountCents, customers } = unbilled();
    assert.deepEqual([hours, amountCents], [650, 65_000]);
    assert.deepEqual(
      customers.map((part) => [part.customerName, part.hours, part.amountCents]),
      [
        ["First Customer", 600, 60_000],
        ["Second", 50, 5000],
      ],
    );
    assert.deepEqual(
      customers[0]?.jobs.map((job) => [job.jobId, job.hours, job.entries.length]),
      [
        [jobId, 300, 2],
        [second, 300, 1],
      ],
    );
    assert.deepEqual([offered().length, offered(customerId).length], [3, 1]);
  });
});

test("hours that wait are grouped by person and week, oldest first", () => {
  const { log, run } = shop();
  log("field", { hours: 100 });
  log("field", { hours: 200, day: YESTERDAY });
  log("field", { hours: 300, day: "2026-03-08" }); // the week before
  log("manager", { hours: 400 });
  const groups = run<Waiting[]>("manager", "time.waiting");
  assert.deepEqual(
    groups.map(({ personName, from, hours }) => [personName, from, hours]),
    [
      ["Finn Field", "2026-03-02", 300],
      ["Finn Field", YESTERDAY, 300],
      ["Mina Manager", YESTERDAY, 400],
    ],
  );
  assert.deepEqual(
    groups.map(({ entries }) => entries[0]?.whyNotApprove),
    [null, null, OWN.message],
  );
});

describe("suggestions from visits", () => {
  const visit = { day: TODAY, start: "22:00", end: "02:00", hours: 400 };
  type Suggestion = { jobId: string; hours: number };

  test("add up per job, round up to a quarter, and go once logged", () => {
    const { run, visits, ids, jobId, addJob, log } = shop();
    const { field: personId = "", field2: other = "" } = ids;
    const second = addJob();
    const cancelled = addJob();
    run("manager", "base.setJobState", { id: cancelled, state: "cancelled" });
    visits.push(
      { ...visit, personId, jobId },
      { ...visit, personId, jobId: second, hours: 110 },
      { ...visit, personId, jobId: second, hours: 100 },
      { ...visit, personId, jobId: cancelled },
      { ...visit, personId: other, jobId },
    );
    const suggested = (day = TODAY) =>
      run<Suggestion[]>("field", "time.suggestions", { day }).map((line) => [
        line.jobId,
        line.hours,
      ]);
    assert.deepEqual(suggested(), [
      [jobId, 400],
      [second, 225],
    ]);
    assert.deepEqual(suggested("2026-03-11"), []);
    log("field", { hours: 100 });
    assert.deepEqual(suggested(), [[second, 225]]);
  });

  test("are your own for a field worker, and anyone's for the office", () => {
    const { run, visits, ids, jobId } = shop();
    visits.push({ ...visit, personId: ids.field ?? "", jobId });
    const asked = { day: TODAY, personId: ids.field };
    assert.equal(run<Suggestion[]>("manager", "time.suggestions", asked).length, 1);
    assert.deepEqual(run("field2", "time.suggestions", asked), []);
  });

  test("are empty with Scheduling off, and hours can still be logged", () => {
    const { run, visits, ids, jobId, turn, log } = shop();
    visits.push({ ...visit, personId: ids.field ?? "", jobId });
    turn("scheduling", false);
    assert.deepEqual(run("field", "time.suggestions", { day: TODAY }), []);
    log("field");
  });
});

describe("what a field worker sees", () => {
  test("no rate or amount anywhere, and nobody else's hours", () => {
    const { log, approve, setRate, run, jobId, refuses, today, ids, ...rest } = shop();
    const { offered, customerId } = rest;
    setRate(9731);
    const id = log("field", { hours: 100, note: "Mine" });
    const other = log("field2", { hours: 100, note: "Secret" });
    approve("manager", [id, other]);
    const seen = [
      run("field", "time.week", { of: TODAY, personId: ids.field2 }),
      run("field", "time.suggestions", { day: TODAY, personId: ids.field2 }),
      run("field", "time.entry", { id }),
      run("field", "base.job", { id: jobId }),
      run("field", "base.history", { ref: `time/${id}` }),
      run("field", "invoices.offered", { customerId }),
      run("field", "invoices.about", { customerId }),
      today("field"),
    ];
    const words = JSON.stringify(seen);
    assert.ok(words.includes("Mine") && offered().length === 2);
    for (const secret of ["9731", "Cents", "Secret", "Fay", other]) {
      assert.ok(!words.includes(secret), secret);
    }
    assert.equal(run<{ office: Office | null }>("field", "time.entry", { id }).office, null);
    refuses(() => run("field", "time.waiting"), NO_ROLE);
    refuses(() => run("field", "time.unbilled"), NO_ROLE);
    refuses(() => run("field", "base.moduleSettings"), NO_ROLE);
  });

  test("only the office may approve, send back or reopen", () => {
    const { log, run, at, approve, refuses } = shop();
    const seen = at(log("field2"));
    refuses(() => approve("field", [seen.id]), NO_ROLE);
    refuses(() => run("field", "time.sendBack", { ...seen, reason: "No" }), NO_ROLE);
    refuses(() => run("field", "time.reopen", { ...seen, reason: "No" }), NO_ROLE);
  });
});

describe("on the screens of others", () => {
  type Panels = { related: { moduleId: string; value: Related }[] };
  const ours = ({ related }: Panels) =>
    related.find(({ moduleId }) => moduleId === "time")?.value ?? { records: [] };

  test("Today has one line per person this person may approve", () => {
    const { log, today, ids } = shop();
    log("field", { hours: 100 });
    log("field", { hours: 250, day: YESTERDAY });
    log("field2");
    log("manager");
    log("manager", { personId: ids.manager2 });
    const linesFor = (who: string) =>
      today(who).attention.map(({ ref, text, detail }) => [ref, text, detail]);
    const field = [
      ["time/approve", "Approve Finn Field's hours", "3.5 hours to approve"],
      ["time/approve", "Approve Fay's hours", "4 hours to approve"],
    ];
    assert.deepEqual(linesFor("manager"), field);
    assert.deepEqual(linesFor("owner"), [
      ...field,
      ["time/approve", "Approve Mina Manager's hours", "4 hours to approve"],
      ["time/approve", "Approve Max's hours", "4 hours to approve"],
    ]);
    assert.deepEqual(linesFor("field"), []);
  });

  test("Today counts unbilled hours for the office and this week for a field worker", () => {
    const { log, approve, today } = shop();
    approve("manager", [log("field", { hours: 100, day: "2026-03-08" }), log("field2")]);
    log("field", { hours: 175 });
    const figureFor = (who: string) =>
      today(who)
        .figures.filter(({ moduleId }) => moduleId === "time")
        .flatMap(({ value }) => value);
    assert.deepEqual(figureFor("owner"), [
      { label: "Hours to bill", value: 500, kind: "hours", path: "time/unbilled" },
    ]);
    assert.deepEqual(figureFor("field"), [
      { label: "Your hours this week", value: 175, kind: "hours", path: "time" },
    ]);
  });

  test("a job page shows the newest 20, own only in the field, and a way to log", () => {
    const { log, run, jobId } = shop();
    for (let day = 1; day <= 22; day += 1) {
      log("field", { hours: 25, day: `2026-02-${String(day).padStart(2, "0")}` });
    }
    log("field2", { hours: 800, day: "2026-02-15" });
    const office = ours(run<Panels>("owner", "base.job", { id: jobId }));
    assert.equal(office.records.length, 20);
    assert.equal(office.records[0]?.day, "2026-02-22");
    assert.ok(office.records.some(({ title }) => title === "Fay, 8 hours"));
    assert.deepEqual(office.start, { label: "Log hours", path: `time/new?job=${jobId}` });
    const field = ours(run<Panels>("field2", "base.job", { id: jobId }));
    assert.deepEqual(
      field.records.map(({ title }) => title),
      ["Fay, 8 hours"],
    );
    run("manager", "base.setJobState", { id: jobId, state: "cancelled" });
    assert.equal(ours(run<Panels>("owner", "base.job", { id: jobId })).start, undefined);
  });

  test("a customer page shows what is not billed yet, with amounts", () => {
    const { log, approve, setRate, run, customerId } = shop();
    setRate(9500);
    log("field2");
    approve("manager", [log("field", { hours: 200 })]);
    const { records } = ours(run<Panels>("manager", "base.customer", { id: customerId }));
    assert.deepEqual(
      records.map(({ title, amountCents }) => [title, amountCents]),
      [["Finn Field, 2 hours", 19_000]],
    );
  });

  test("with the module off nothing is left on them, and the hours come back unchanged", () => {
    const { log, approve, setRate, turn, offered, today, unbilled, refuses, run } = shop();
    setRate(9500);
    approve("manager", [log("field")]);
    log("field2");
    const before = unbilled();
    turn("time", false);
    assert.deepEqual([offered(), today("owner").attention], [[], []]);
    refuses(() => run("field", "time.week", { of: TODAY }), {
      kind: "missing",
      message: "Time and billing is turned off. An owner can turn it on again in Settings.",
    });
    turn("time", true);
    assert.deepEqual(unbilled(), before);
  });
});

describe("the sample", () => {
  const DEAL = "willow-lighting";
  const ask = <T>(personId: string, operation: string, input: object = {}): T => {
    const [moduleId = "", name = ""] = operation.split(".");
    const { engine } = sample;
    return engine.run({ companyId: "sample", personId }, moduleId, name, input) as T;
  };
  const sample = sampleAt(new Date("2026-12-28T15:00:00Z"));

  test("has the hours and amounts the other samples count on", () => {
    const { hours, amountCents, customers } = ask<Unbilled>("rosa", "time.unbilled");
    assert.deepEqual([hours, amountCents], [1650, 156_750]);
    assert.deepEqual(
      customers.map((part) => [part.hours, part.amountCents]),
      [
        [1150, 109_250],
        [500, 47_500],
      ],
    );
    const waiting = ask<Waiting[]>("rosa", "time.waiting").flatMap(({ entries }) => entries);
    assert.deepEqual([waiting.length, waiting.reduce((all, { hours: h }) => all + h, 0)], [3, 950]);
  });

  test("is the same in both storages", () => {
    const [memory, sqlite] = Object.values(storages).map((open) => {
      const { storage } = sampleAt(new Date("2026-12-28T15:00:00Z"), open());
      return storage.list("sample", "time_entries");
    });
    assert.equal(memory?.length, 7);
    assert.deepEqual(memory, sqlite);
  });

  test("holds the story of the steps to try", () => {
    const of = "2026-12-28";
    const { sentBack } = ask<Week>("theo", "time.week", { of });
    assert.deepEqual(
      sentBack.map(({ hours, reason }) => [hours, reason]),
      [[900, "The visit was five hours. Please check."]],
    );
    const mayApprove = (who: string) =>
      ask<Waiting[]>(who, "time.waiting")
        .filter(({ entries }) => entries.every(({ whyNotApprove }) => whyNotApprove === null))
        .map(({ personName }) => personName);
    assert.deepEqual(mayApprove("dana"), ["Theo Banner", "Priya Nair"]);
    assert.ok(mayApprove("rosa").includes("Dana Whitlock"));
  });

  test("guides the office to log hours on the job that came from the deal", () => {
    const { engine, storage, owner } = sampleAt(new Date("2026-12-28T15:00:00Z"));
    const step = (personId = "rosa") => {
      const steps = engine.run({ ...owner, personId }, "base", "guide", {}) as GuideStep[];
      return steps.find(({ order }) => order === 50);
    };
    const dealNow = () => {
      const deal = storage.list("sample", "pipeline_deals").find(({ id }) => id === DEAL);
      return { id: DEAL, version: deal?.version };
    };
    assert.equal(step(), undefined);
    const { review } = engine.run(owner, "pipeline", "deal", { id: DEAL }) as { review: string };
    engine.run(owner, "pipeline", "sendQuote", { ...dealNow(), review });
    engine.run(owner, "pipeline", "winDeal", dealNow());
    const job = storage
      .list("sample", "base_jobs")
      .find((row) => row.sourceRef === `pipeline/${DEAL}`);
    const path = `time/new?job=${job?.id}`;
    assert.deepEqual(step(), { order: 50, text: "Log hours on the job", path, done: false });
    assert.equal(step("theo"), undefined);
    engine.run({ ...owner, personId: "theo" }, "time", "log", {
      jobId: job?.id,
      day: "2026-12-28",
      hours: 100,
    });
    assert.equal(step()?.done, true);
  });
});

test("the module is found under the id the other modules know it by", () => {
  assert.ok(allModules.some(({ schema }) => schema.id === "time" && schema.order === 30));
});
