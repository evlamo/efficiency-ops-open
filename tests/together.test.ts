/* Two people, or two tabs, that act on the same thing at the same time. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Refusal } from "../src/core/refusal.ts";
import { type TestCompany, testCompany } from "./support.ts";

interface Seen {
  id: string;
  version: number;
}

interface FoundRequest extends Seen {
  title: string;
  reason: string;
  state: string;
  about: string | null;
}

/** The refusal of something that must not go through. */
function refused(work: () => unknown): Refusal {
  try {
    work();
  } catch (error) {
    if (error instanceof Refusal) return error;
    throw error;
  }
  return assert.fail("This should have been refused");
}

/** Refused because the screen was out of date, in words that say what happened. */
function outOfDate(work: () => unknown, says: RegExp = /./): void {
  const { kind, message, about } = refused(work);
  assert.equal(kind, "conflict", message);
  assert.equal(about.isStale, true, message);
  assert.match(message, says);
  assert.doesNotMatch(message, /reload|version/i);
}

const addCustomer = ({ as }: TestCompany, name: string): Seen =>
  as("owner", "base.addCustomer", { name });

function addJob({ as }: TestCompany, customerId: string, title: string): Seen {
  const { id }: Seen = as("owner", "base.addJob", { title, customerId, billing: "actual" });
  const { job }: { job: Seen } = as("owner", "base.job", { id });
  return job;
}

const requests = ({ storage }: TestCompany) =>
  storage.list("acme", "approvals_requests") as unknown as FoundRequest[];

/** A $240 expense of the field worker, which needs a yes. */
function waitingExpense(on?: readonly string[]) {
  const company = testCompany({ on });
  const first = addJob(company, company.customerId, "First job");
  const second = addJob(company, addCustomer(company, "Second Customer").id, "Second job");
  const { id }: Seen = company.as("field", "expenses.add", {
    title: "Drill rental",
    amountCents: 240_00,
    day: "2026-03-10",
    category: "other",
    paidWith: "own",
    jobId: first.id,
    charge: true,
  });
  const cost = () =>
    company.storage.find("acme", "expenses_costs", id) as unknown as Seen & {
      state: string;
      jobId: string;
    };
  return { ...company, company, first, second, id, cost };
}

describe("a yes is for exactly what the page showed", () => {
  test("an expense that moved to another job cannot be approved from the older page", () => {
    const { as, company, second, cost } = waitingExpense();
    const [shown] = requests(company);
    assert.ok(shown);
    as("manager", "expenses.setCharge", { ...cost(), jobId: second.id, charge: true });

    const approve = { id: shown.id, version: shown.version, approve: true };
    outOfDate(() => as("owner", "approvals.decide", approve), /J-102 Second job/);
    assert.equal(cost().state, "waiting");

    const [now, ...more] = requests(company);
    assert.deepEqual(more, []);
    assert.equal(now?.state, "waiting");
    assert.match(now?.reason ?? "", /J-102 Second job.*Second Customer/);
    as("owner", "approvals.decide", { ...approve, version: now?.version });
    assert.equal(cost().state, "approved");
  });

  test("the same when only who pays changed", () => {
    const { as, company, first, cost } = waitingExpense();
    const [shown] = requests(company);
    assert.match(shown?.reason ?? "", /First Customer/);
    as("manager", "expenses.setCharge", { ...cost(), jobId: first.id, charge: false });
    outOfDate(() => as("owner", "approvals.decide", { ...shown, approve: true }));
    assert.match(requests(company)[0]?.reason ?? "", /^For J-\d+ First job$/);
  });

  test("the same when its job went to another customer", () => {
    const { as, company, first, cost } = waitingExpense();
    const [shown] = requests(company);
    const before = cost();
    const other = addCustomer(company, "Third Customer");
    as("owner", "base.editJob", {
      ...first,
      title: "First job",
      customerId: other.id,
      billing: "actual",
    });
    outOfDate(() => as("owner", "approvals.decide", { ...shown, approve: true }));
    assert.match(requests(company)[0]?.reason ?? "", /Third Customer/);
    assert.ok(cost().version > before.version);
  });

  test("with Approvals off, on the page of the expense itself", () => {
    const { as, second, cost } = waitingExpense(["expenses"]);
    const shown = cost();
    as("manager", "expenses.setCharge", { ...shown, jobId: second.id, charge: true });
    outOfDate(() => as("owner", "expenses.decide", { ...shown, approve: true }), /J-102/);
    assert.equal(cost().state, "waiting");
    as("owner", "expenses.decide", { ...cost(), approve: true });
    assert.equal(cost().state, "approved");
  });

  test("a request that waited while Approvals was off has the new facts afterwards", () => {
    const { as, company, second, cost } = waitingExpense();
    as("owner", "base.setModule", { id: "approvals", on: false });
    as("manager", "expenses.setCharge", { ...cost(), jobId: second.id, charge: true });
    as("owner", "base.setModule", { id: "approvals", on: true });
    assert.match(requests(company)[0]?.reason ?? "", /J-102 Second job/);
  });

  test("a change that says the same again leaves the request alone", () => {
    const { as, company, first, cost } = waitingExpense();
    const [shown] = requests(company);
    as("manager", "expenses.setCharge", { ...cost(), jobId: first.id, charge: true });
    assert.equal(requests(company)[0]?.version, shown?.version);
  });

  test("a deal that went to another customer needs a new yes for its discount", () => {
    const { company, as, deal, edit } = discounted();
    const [shown] = requests(company);
    edit({ customerId: addCustomer(company, "Second Customer").id });
    assert.equal(deal().discountState, "none");
    assert.equal(requests(company)[0]?.state, "withdrawn");
    refused(() => as("owner", "approvals.decide", { ...shown, approve: true }));

    const reason = "Still fair";
    as("manager", "pipeline.askForDiscount", { id: deal().id, version: deal().version, reason });
    const again = requests(company).find(({ state }) => state === "waiting");
    as("owner", "approvals.decide", { ...again, approve: true });
    assert.equal(deal().discountState, "approved");
    edit({ customerId: company.customerId });
    assert.equal(deal().discountState, "none");
  });

  test("hours on a job that went to another customer are looked at again", () => {
    const company = testCompany();
    const { as, storage } = company;
    const job = addJob(company, company.customerId, "First job");
    const { id }: Seen = as("field", "time.log", { jobId: job.id, day: "2026-03-10", hours: 200 });
    const entry = () => storage.find("acme", "time_entries", id) as unknown as Seen;
    const { version } = entry();
    const other = addCustomer(company, "Second Customer");
    const customerId = other.id;
    as("owner", "base.editJob", { ...job, title: "First job", customerId, billing: "actual" });
    const rateCents = rateShown(company);
    const approve = (seen: number) =>
      as("owner", "time.approve", { entries: [{ id, version: seen, charge: true }], rateCents });
    outOfDate(() => approve(version), /Second Customer/);
    approve(entry().version);
  });

  describe("a person working alone whose answer got lost", () => {
    const setup = () => {
      const company = testCompany();
      const { id } = addJob(company, company.customerId, "First job");
      const job = () => company.storage.find("acme", "base_jobs", id) as unknown as Job;
      const set = (state: string, version: number, key: string) =>
        company.as("owner", "base.setJobState", { id, version, state }, key);
      const { version } = job();
      // It is saved, but the answer never comes back. The page keeps the key for the next press.
      set("done", version, "lost-answer-key");
      return { job, set, version };
    };
    interface Job {
      state: string;
      version: number;
    }

    test("can reopen the job that the page now shows as done", () => {
      const { job, set } = setup();
      set("open", job().version, "lost-answer-key");
      assert.equal(job().state, "open");
      // The new answer got lost too: the same press again does nothing a second time.
      const { version } = job();
      set("open", version - 1, "lost-answer-key");
      assert.deepEqual([job().state, job().version], ["open", version]);
    });

    test("hears that the first try was saved while the page does not show it yet", () => {
      const { job, set, version } = setup();
      const again = () => set("cancelled", version, "lost-answer-key");
      assert.throws(
        again,
        /^Refusal: Your first try was saved: Marked J-\d+ as done\. .*try again/,
      );
      assert.equal(job().state, "done");
    });
  });

  // A module that is off cannot be asked anything, but its records must not fall behind.
  describe("also when the job moved while the module was off", () => {
    const move = (company: TestCompany, job: Seen, customerId: string) =>
      company.as("owner", "base.editJob", {
        ...job,
        title: "First job",
        customerId,
        billing: "actual",
      });
    const during = (company: TestCompany, off: readonly string[], work: () => void) => {
      const turn = (id: string, on: boolean) => company.as("owner", "base.setModule", { id, on });
      for (const id of off) turn(id, false);
      work();
      for (const id of off) turn(id, true);
    };

    test("hours", () => {
      const company = testCompany();
      const { as, storage } = company;
      const job = addJob(company, company.customerId, "First job");
      const { id }: Seen = as("field", "time.log", {
        jobId: job.id,
        day: "2026-03-10",
        hours: 200,
      });
      const entry = () => storage.find("acme", "time_entries", id) as unknown as Seen;
      const { version } = entry();
      const other = addCustomer(company, "Second Customer").id;
      during(company, ["time"], () => move(company, job, other));
      const rateCents = rateShown(company);
      const approve = (seen: number) =>
        as("owner", "time.approve", { entries: [{ id, version: seen, charge: true }], rateCents });
      outOfDate(() => approve(version), /J-\d+ is now for Second Customer/);
      approve(entry().version);
    });

    test("hours, unless nothing about the job changed", () => {
      const company = testCompany();
      const job = addJob(company, company.customerId, "First job");
      const hours = { jobId: job.id, day: "2026-03-10", hours: 200 };
      const { id }: Seen = company.as("field", "time.log", hours);
      const rateCents = rateShown(company);
      during(company, ["time"], () => {});
      const entries = [{ id, version: 1, charge: true }];
      company.as("owner", "time.approve", { entries, rateCents });
    });

    for (const off of [["expenses"], ["approvals"], ["expenses", "approvals"]]) {
      test(`an expense, with ${off.join(" and ")} off`, () => {
        const { as, company, first, cost } = waitingExpense();
        const [shown] = requests(company);
        const before = cost();
        const other = addCustomer(company, "Third Customer").id;
        during(company, off, () => move(company, first, other));
        assert.ok(cost().version > before.version);
        outOfDate(() => as("owner", "approvals.decide", { ...shown, approve: true }));
        assert.match(requests(company)[0]?.reason ?? "", /Third Customer/);
      });
    }

    test("an expense that is decided on its own page", () => {
      const { as, company, first, cost } = waitingExpense(["expenses"]);
      const shown = cost();
      const other = addCustomer(company, "Third Customer").id;
      during(company, ["expenses"], () => move(company, first, other));
      outOfDate(() => as("owner", "expenses.decide", { ...shown, approve: true }), /Third/);
      assert.equal(cost().state, "waiting");
    });
  });

  test("hours are approved at the rate that was shown", () => {
    const company = testCompany();
    const { as, storage } = company;
    const job = addJob(company, company.customerId, "First job");
    const { id }: Seen = as("field", "time.log", { jobId: job.id, day: "2026-03-10", hours: 200 });
    const rateCents = rateShown(company);
    saveSettings(company, "time", { hourlyRateCents: 130_00 });
    const entries = [{ id, version: 1, charge: true }];
    outOfDate(() => as("owner", "time.approve", { entries, rateCents }), /\$130\.00/);
    as("owner", "time.approve", { entries, rateCents: rateShown(company) });
    assert.equal(storage.find("acme", "time_entries", id)?.rateCents, 130_00);
  });
});

const rateShown = ({ as }: TestCompany): number =>
  (as("owner", "time.waiting") as { rateCents: number }[])[0]?.rateCents ?? 0;

/** A quote with a discount that waits for a yes. */
function discounted() {
  const company = testCompany();
  const { as, storage, customerId, owner } = company;
  const details = { title: "Lights", customerId, ownerId: owner.personId, notes: "" };
  const { id }: Seen = as("owner", "pipeline.addDeal", details);
  const deal = () =>
    storage.find("acme", "pipeline_deals", id) as unknown as Seen & {
      stage: string;
      discountState: string;
    };
  const lines = [{ description: "Lights", quantity: 100, unitCents: 1000_00, taxable: true }];
  const quote = (discountPercent: number) =>
    as("owner", "pipeline.saveQuote", { ...deal(), billing: "fixed", lines, discountPercent });
  const edit = (values: object) =>
    as("manager", "pipeline.editDeal", { ...details, ...values, id, version: deal().version });
  quote(2000);
  const ask = { id, version: deal().version, reason: "20% is fair" };
  as("manager", "pipeline.askForDiscount", ask);
  return { ...company, company, id, deal, quote, edit };
}

describe("a deal that two people work on", () => {
  test("a reason for one discount does not go with another", () => {
    const { as, company, id, deal, quote } = discounted();
    quote(1500);
    const seen = deal().version;
    quote(4000);
    const ask = { id, version: seen, reason: "15% is fair" };
    outOfDate(() => as("manager", "pipeline.askForDiscount", ask), /Saved the quote/);
    assert.deepEqual(
      requests(company).map(({ state }) => state),
      ["withdrawn"],
    );
  });

  test("a quote that changed cannot be won, and the answer says what happened", () => {
    const { as, id, deal, quote } = discounted();
    quote(0);
    as("owner", "pipeline.sendQuote", { id, version: deal().version });
    const seen = deal().version;
    quote(500);
    outOfDate(() => as("manager", "pipeline.winDeal", { id, version: seen }), /Saved the quote/);
    assert.equal(deal().stage, "new");
  });

  // An invoice needs the total that was shown. A quote does not: it keeps the tax rate it was
  // saved with, so its total changes only with its version.
  test("a quote is sent with the total that was shown, also after a tax change", () => {
    const { as, id, deal, quote } = discounted();
    quote(0);
    const total = () =>
      (as("owner", "pipeline.board") as { id: string; totalCents: number }[]).find(
        (one) => one.id === id,
      )?.totalCents;
    const seen = { version: deal().version, total: total() };
    const { company }: { company: Seen } = as("owner", "base.start");
    as("owner", "base.saveCompany", { ...company, taxPercent: 900 });
    as("owner", "pipeline.sendQuote", { id, version: seen.version });
    assert.equal(seen.total, 1080_00);
    assert.equal(total(), 1080_00);
  });

  test("an older page cannot mark it as lost, or reopen it", () => {
    const { as, id, deal, quote } = discounted();
    const seen = deal().version;
    quote(0);
    const lose = (version: number) =>
      as("manager", "pipeline.loseDeal", { id, version, reason: "Too slow" });
    outOfDate(() => lose(seen));
    lose(deal().version);
    outOfDate(() => as("owner", "pipeline.reopenDeal", { id, version: seen, reason: "Back" }));
  });
});

/** An invoice for $1,000.00 with nothing to tax, still a draft. */
function invoiced({ taxable = false } = {}) {
  const company = testCompany();
  const { as, storage, customerId } = company;
  const { id }: Seen = as("owner", "invoices.addInvoice", { customerId, jobId: null, work: [] });
  const found = () =>
    as("owner", "invoices.invoice", { id }) as {
      invoice: Seen & { state: string; balance: { totalCents: number; owedCents: number } };
      payments: Seen[];
    };
  const line = { workRef: null, description: "Work", quantity: 100, unitCents: 1000_00, taxable };
  const save = (note: string) =>
    as("manager", "invoices.saveDraft", {
      id,
      version: found().invoice.version,
      lines: [line],
      dueDays: 30,
      note,
    });
  save("");
  const send = () => {
    const { version, balance } = found().invoice;
    as("owner", "invoices.sendInvoice", { id, version, totalCents: balance.totalCents });
  };
  const pay = (version: number, amountCents = 300_00) =>
    as("owner", "invoices.recordPayment", {
      id,
      version,
      amountCents,
      paidOn: "2026-03-10",
      method: "check",
      note: "check 881",
    });
  const rows = () => storage.list("acme", "invoices_invoices");
  return { ...company, company, id, found, save, send, pay, rows };
}

describe("an invoice that two people work on", () => {
  test("the same part payment is not recorded twice, and a second real one can be", () => {
    const { found, send, pay } = invoiced();
    send();
    const { version } = found().invoice;
    pay(version);
    outOfDate(() => pay(version), /Recorded a payment of \$300\.00/);
    assert.equal(found().payments.length, 1);
    pay(found().invoice.version);
    assert.equal(found().payments.length, 2);
    assert.equal(found().invoice.balance.owedCents, 400_00);
  });

  test("an undone payment also counts as a change", () => {
    const { as, found, send, pay } = invoiced();
    send();
    pay(found().invoice.version);
    const { invoice, payments } = found();
    const undo = { id: payments[0]?.id, version: invoice.version, reason: "Wrong invoice" };
    as("manager", "invoices.undoPayment", undo);
    outOfDate(() => pay(invoice.version), /Undid the payment/);
    const cancel = { id: invoice.id, version: invoice.version, reason: "Wrong" };
    outOfDate(() => as("owner", "invoices.voidInvoice", cancel));
  });

  test("a draft that someone else changed is not deleted from an older page", () => {
    const { as, id, found, save, rows } = invoiced();
    const { version } = found().invoice;
    save("Written by Mina");
    outOfDate(() => as("owner", "invoices.deleteDraft", { id, version }), /Changed the draft/);
    assert.equal(rows().length, 1);
    as("owner", "invoices.deleteDraft", { id, version: found().invoice.version });
    assert.equal(rows().length, 0);
  });

  test("it is sent with the total that was shown", () => {
    const { as, id, found, send } = invoiced({ taxable: true });
    const { version, balance } = found().invoice;
    assert.equal(balance.totalCents, 1080_00);
    const { company }: { company: Seen } = as("owner", "base.start");
    as("owner", "base.saveCompany", { ...company, taxPercent: 900 });
    const old = { id, version, totalCents: balance.totalCents };
    outOfDate(() => as("owner", "invoices.sendInvoice", old), /\$1,090\.00/);
    assert.equal(found().invoice.state, "draft");
    send();
    assert.equal(found().invoice.state, "sent");
  });

  test("a draft that was deleted says so", () => {
    const { as, id, found } = invoiced();
    as("owner", "invoices.deleteDraft", { id, version: found().invoice.version });
    assert.match(refused(() => as("owner", "invoices.invoice", { id })).message, /deleted/);
    const line = { description: "Late", quantity: 100, unitCents: 1_00, taxable: false };
    const lines = [{ ...line, workRef: null, jobId: null }];
    const late = { id, version: 2, lines, dueDays: 30, note: "Late" };
    const { message } = refused(() => as("manager", "invoices.saveDraft", late));
    assert.match(message, /deleted.*nothing was saved/i);
  });
});

/** These have a version too, but the demo has no record that gets this far. See seen.test.ts. */
describe("an older page also cannot", () => {
  test("add work to a draft", () => {
    const { as, company, id } = waitingExpense();
    const [request] = requests(company);
    as("owner", "approvals.decide", { ...request, approve: true, answer: "" });
    const { customerId } = company;
    const draft: Seen = as("owner", "invoices.addInvoice", { customerId, jobId: null, work: [] });
    const add = { id: draft.id, version: 9, work: [{ ref: `expenses/${id}` }] };
    outOfDate(() => as("owner", "invoices.addWork", add));
    as("owner", "invoices.addWork", { ...add, version: 1 });
  });

  test("mark an order as received", () => {
    const { as, storage } = testCompany({ on: ["inventory"] });
    const details = { name: "Breaker", number: "", kind: "", place: "", unit: "each" };
    const counts = { onHand: 0, warnAt: 0, orderSize: 1_00 };
    const amounts = { ...counts, costCents: 9_80, priceCents: 15_00 };
    const part: Seen = as("owner", "inventory.addPart", { ...details, ...amounts });
    const order = { partId: part.id, quantity: 20_00, unitCents: 9_80 };
    const { id }: Seen = as("manager", "inventory.order", order);
    const receive = { id, version: 9, quantity: 20_00 };
    outOfDate(() => as("manager", "inventory.receive", receive));
    const { version } = storage.find("acme", "inventory_orders", id) as unknown as Seen;
    as("manager", "inventory.receive", { ...receive, version });
  });

  test("withdraw a request", () => {
    const { as } = testCompany();
    const ask = { title: "Boots", amountCents: 90_00, reason: "Mine are worn out." };
    const { id }: Seen = as("field", "approvals.ask", ask);
    outOfDate(() => as("field", "approvals.withdraw", { id, version: 9 }));
    as("field", "approvals.withdraw", { id, version: 1 });
  });
});

interface Settings {
  [id: string]: { settings: Record<string, unknown>; version: number };
}

function saveSettings({ as }: TestCompany, id: string, values: object, version?: number) {
  const now = (as("owner", "base.moduleSettings") as Settings)[id];
  as("owner", "base.saveModuleSettings", { id, version: version ?? now?.version, values });
}

describe("settings and jobs", () => {
  test("an older form does not overwrite the settings of a module", () => {
    const company = testCompany();
    const settings = () => (company.as("owner", "base.moduleSettings") as Settings).pipeline;
    const seen = settings()?.version;
    const both = { discountLimit: 1000, quoteDays: 30, quoteTerms: "Written by the other owner" };
    saveSettings(company, "pipeline", both, seen);
    const older = { ...both, quoteDays: 45, quoteTerms: "As it was" };
    outOfDate(() => saveSettings(company, "pipeline", older, seen), /Pipeline|settings/i);
    assert.equal(settings()?.settings.quoteTerms, "Written by the other owner");
    // Another module is another form.
    saveSettings(company, "time", { hourlyRateCents: 100_00 });
  });

  test("an older list of what is paid now does not replace a newer one", () => {
    const { as } = testCompany();
    const costs = () => as("owner", "base.costs") as { rows: object[]; version: number };
    const { version } = costs();
    const rows = [{ kind: "Scheduling", yearlyCents: 924_00 }];
    as("owner", "base.saveCosts", { rows, version });
    outOfDate(() => as("owner", "base.saveCosts", { rows: [], version }));
    assert.deepEqual(costs().rows, rows);
    as("owner", "base.saveCosts", { rows: [], version: costs().version });
    assert.deepEqual(costs().rows, []);
  });

  test("a canceled job is not marked as done from an older page", () => {
    const company = testCompany();
    const { as } = company;
    const { id, version } = addJob(company, company.customerId, "First job");
    as("manager", "base.setJobState", { id, version, state: "cancelled" });
    const done = { id, version, state: "done" };
    outOfDate(() => as("owner", "base.setJobState", done), /Mina Manager.*as canceled/);
  });

  test("a refusal does not tell a field worker who or what they may not see", () => {
    const { as, cost } = waitingExpense();
    const shown = cost();
    as("manager", "expenses.setCharge", { ...shown, charge: false });
    const cancel = { id: shown.id, version: shown.version, reason: "Mistake" };
    const { message } = refused(() => as("field", "expenses.cancel", cancel));
    assert.doesNotMatch(message, /\$/);
  });
});

describe("a screen that was drawn for someone else", () => {
  test("cannot save as whoever is signed in now, and says who that is", () => {
    const { engine, storage, owner, as } = testCompany();
    const people: (Seen & { role: string })[] = as("owner", "base.people");
    const personId = people.find(({ role }) => role === "manager")?.id ?? "";
    const manager = { ...owner, personId };
    const add = (shownTo?: string) =>
      engine.run(manager, "base", "addCustomer", { name: "New" }, undefined, shownTo);
    const { kind, message } = refused(() => add(owner.personId));
    assert.equal(kind, "conflict");
    assert.match(message, /Mina Manager is signed in/);
    assert.equal(storage.list("acme", "base_customers").length, 1);
    add(personId);
    // The name only stops a mistake. It never decides who acts.
    const [last] = storage.list("acme", "base_history").slice(-1);
    assert.equal(last?.personId, personId);
    assert.doesNotThrow(() => engine.run(manager, "base", "jobs", {}, undefined, owner.personId));
  });
});

describe("a save whose answer never came", () => {
  const hours = (jobId: string, note: string) => ({ jobId, day: "2026-03-10", hours: 400, note });

  test("is not saved a second time with corrected text, and says what was saved", () => {
    const company = testCompany();
    const { as, storage } = company;
    const job = addJob(company, company.customerId, "First job");
    const { id }: Seen = as("field", "time.log", hours(job.id, "Hung the dor"), "one-press-of-it");
    const again = refused(() =>
      as("field", "time.log", hours(job.id, "Hung the door"), "one-press-of-it"),
    );
    assert.equal(again.kind, "conflict");
    assert.match(again.message, /was saved.*Logged 4 hours for Finn Field/);
    assert.deepEqual(again.about, { isStale: true, ref: `time/${id}` });
    assert.equal(storage.list("acme", "time_entries").length, 1);
    as("field", "time.log", hours(job.id, "Hung the door"), "another-press-of-it");
    assert.equal(storage.list("acme", "time_entries").length, 2);
  });

  test("a payment is saved once when it is sent again, also after the page was read again", () => {
    const company = invoiced();
    company.send();
    const { version } = company.found().invoice;
    const pay = (seen: number, note: string) =>
      company.as(
        "owner",
        "invoices.recordPayment",
        {
          id: company.id,
          version: seen,
          amountCents: 300_00,
          paidOn: "2026-03-10",
          method: "check",
          note,
        },
        "one-press-of-it",
      );
    pay(version, "chek 887");
    pay(version, "chek 887");
    pay(company.found().invoice.version, "chek 887");
    assert.equal(company.found().payments.length, 1);
    const { message } = refused(() => pay(version, "check 887"));
    assert.match(message, /Recorded a payment of \$300\.00/);
    assert.equal(company.found().payments.length, 1);
  });
});
