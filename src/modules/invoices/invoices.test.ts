import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  allModules,
  refusal,
  sampleAt,
  type TestCompany,
  testCompany,
} from "../../../tests/support.ts";
import { balanceOf } from "./rules.ts";
import type { Invoice, Payment } from "./schema.ts";

type Work = { ref: string; cents: number }[];
type Read = {
  invoice: Invoice & { balance: ReturnType<typeof balanceOf> };
  payments: Payment[];
  review: string;
};

const LINE = {
  description: "Labor",
  quantity: 150,
  unitCents: 9_500,
  taxable: false,
  workRef: null,
  jobId: null,
  taxPercent: null,
  day: null,
};

const LIGHTS = { description: "Lights", quantity: 200, unitCents: 10_000, taxable: true };

/** A deal that was won, so its work can be billed. Its price is 200.00 before tax. */
function winDeal(company: TestCompany, lines: object[] = [LIGHTS], discountPercent = 0): string {
  const deal: { id: string } = company.as("manager", "pipeline.addDeal", {
    title: "New lights",
    customerId: company.customerId,
    ownerId: company.owner.personId,
  });
  const { id } = deal;
  const quote = { id, version: 1, lines, discountPercent, billing: "fixed" };
  company.as("manager", "pipeline.saveQuote", quote);
  company.as("manager", "pipeline.sendQuote", { id, version: 2 });
  company.as("manager", "pipeline.winDeal", { id, version: 3 });
  return id;
}

function unbilled(company: TestCompany): Work {
  const { customerId } = company;
  const found: { work: Work } = company.as("manager", "invoices.work", { customerId });
  return found.work;
}

function draft(company: TestCompany, work: { ref: string }[] = []): string {
  const input = { customerId: company.customerId, jobId: null, work };
  const { id }: { id: string } = company.as("manager", "invoices.addInvoice", input);
  return id;
}

const read = (company: TestCompany, id: string): Read =>
  company.as("manager", "invoices.invoice", { id });

function save(company: TestCompany, id: string, lines: object[]): void {
  const { version } = read(company, id).invoice;
  company.as("manager", "invoices.saveDraft", { id, version, lines, dueDays: 14, note: "" });
}

function send(company: TestCompany, id: string): void {
  const { version } = read(company, id).invoice;
  company.as("manager", "invoices.sendInvoice", { id, version });
}

function setTax(company: TestCompany, taxPercent: number): void {
  const start: { company: object } = company.as("owner", "base.start");
  company.as("owner", "base.saveCompany", { ...start.company, taxPercent });
}

/** Another name and address, and other money. */
function moveCompany(company: TestCompany): void {
  const start: { company: object } = company.as("owner", "base.start");
  const moved = { name: "Renamed Trading", address: "99 New Street", currency: "EUR" };
  const { review }: { review: string } = company.as("owner", "base.currencyImpact");
  company.as("owner", "base.saveCompany", {
    ...start.company,
    ...moved,
    currencyReview: `${review}:EUR`,
  });
}

function sentInvoice(company: TestCompany): string {
  const id = draft(company);
  save(company, id, [LINE]);
  send(company, id);
  return id;
}

const pay = (company: TestCompany, id: string, amountCents: number, paidOn = "2026-03-10") =>
  company.as("manager", "invoices.recordPayment", { id, amountCents, paidOn, method: "check" });

describe("work is billed once", () => {
  test("a quote still has its currency when Pipeline is turned off after drafting", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref }]);
    company.as("owner", "base.setModule", { id: "pipeline", on: false });
    moveCompany(company);
    assert.throws(() => send(company, id), /USD.*EUR.*switch back/);
    assert.equal(read(company, id).invoice.state, "draft");
  });

  test("a matching total does not excuse a different paper, even a day later", () => {
    const company = testCompany();
    const id = draft(company);
    save(company, id, [LINE]);
    const seen = () => {
      const {
        review,
        invoice: { version, balance },
      } = read(company, id);
      return { id, review, version, totalCents: balance.totalCents };
    };
    const press = (input: object) => company.as("manager", "invoices.sendInvoice", input);
    for (const change of [
      () => company.wait(1),
      () => moveCompany(company),
      () =>
        company.as("owner", "base.saveModuleSettings", {
          id: "invoices",
          values: { terms: "Pay at the desk", dueDays: 14 },
        }),
      () => save(company, id, [{ ...LINE, description: "Parts" }]),
    ]) {
      const old = seen();
      change();
      assert.equal(old.totalCents, seen().totalCents);
      assert.throws(() => press(old), /review it again/);
      assert.equal(read(company, id).invoice.state, "draft");
    }
    const latest = seen();
    press(latest);
    assert.throws(() => press(latest), /already sent/);
  });
  test("a draft holds it, so a second draft cannot take it", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    assert.deepEqual(
      unbilled(company).map((item) => [item.ref, item.cents]),
      [[ref, 20_000]],
    );
    draft(company, [{ ref }]);
    assert.deepEqual(unbilled(company), []);
    assert.throws(() => draft(company, [{ ref }]), refusal("conflict"));
  });

  test("it is free again when the draft is deleted", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref }]);
    company.as("manager", "invoices.deleteDraft", { id });
    assert.equal(unbilled(company).length, 1);
    draft(company, [{ ref }]);
  });

  test("it is free again when its line is taken off the draft, and only then", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref }]);
    save(company, id, [...read(company, id).invoice.lines, LINE]);
    assert.equal(unbilled(company).length, 0);
    save(company, id, [LINE]);
    assert.equal(unbilled(company).length, 1);
  });

  test("it is free again when the invoice is voided, and held until then", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref }]);
    send(company, id);
    assert.equal(unbilled(company).length, 0);
    company.as("manager", "invoices.voidInvoice", { id, reason: "Wrong customer" });
    assert.equal(unbilled(company).length, 1);
  });

  test("the same work twice in one request gives one line", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref }, { ref }]);
    assert.equal(read(company, id).invoice.lines.length, 1);
  });

  test("a quote stays whole: one of its lines cannot be dropped or doubled", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company, [LIGHTS, { ...LINE, unitCents: 1_000 }], 500)}`;
    const id = draft(company, [{ ref }]);
    const { lines } = read(company, id).invoice;
    // Two lines of work, and the discount on taxed and on untaxed work.
    assert.equal(lines.length, 4);
    for (const at of lines.keys()) {
      const rest = lines.filter((_, index) => index !== at);
      assert.throws(() => save(company, id, rest), refusal("invalid"));
    }
    assert.throws(() => save(company, id, [...lines, ...lines.slice(0, 1)]), refusal("invalid"));
    assert.equal(read(company, id).invoice.lines.length, 4);
    save(company, id, [...lines.map((line) => ({ ...line, description: "Changed" })), LINE]);
    assert.deepEqual(unbilled(company), []);
    save(company, id, [LINE]);
    assert.equal(unbilled(company).length, 1);
  });

  test("a line cannot claim work by naming it", () => {
    const company = testCompany();
    const ref = `pipeline/${winDeal(company)}`;
    const id = draft(company);
    const typed = [{ ...LINE, workRef: ref }];
    assert.throws(() => save(company, id, typed), refusal("conflict"));
    assert.equal(unbilled(company).length, 1);
  });

  test("a deal on a draft cannot be reopened", () => {
    const company = testCompany();
    const dealId = winDeal(company);
    draft(company, [{ ref: `pipeline/${dealId}` }]);
    const input = { id: dealId, reason: "They want more lights" };
    const reopen = () => company.as("owner", "pipeline.reopenDeal", input);
    assert.throws(reopen, refusal("conflict"));
  });

  test("a repeated click makes one draft", () => {
    const company = testCompany();
    const input = { customerId: company.customerId, jobId: null, work: [] };
    const click = (): { id: string } =>
      company.as("manager", "invoices.addInvoice", input, "same-click");
    assert.equal(click().id, click().id);
    const all: unknown[] = company.as("manager", "invoices.invoices");
    assert.equal(all.length, 1);
  });
});

describe("the tax on an invoice", () => {
  const taxed = { ...LINE, taxable: true };
  const totalOf = (company: TestCompany, id: string) =>
    read(company, id).invoice.balance.totalCents;

  test("is what the customer accepted on the quote, also after the rate changes", () => {
    const company = testCompany();
    const dealId = winDeal(company);
    const quote = company.as("owner", "pipeline.board") as { totalCents: number }[];
    setTax(company, 1_000);
    const id = draft(company, [{ ref: `pipeline/${dealId}` }]);
    assert.equal(totalOf(company, id), 21_600);
    assert.equal(quote[0]?.totalCents, 21_600);
    save(company, id, [...read(company, id).invoice.lines, LINE]);
    send(company, id);
    assert.equal(read(company, id).invoice.taxPercent, 800);
    assert.equal(totalOf(company, id), 21_600 + 14_250);
  });

  test("is one rate, so a quote with the old rate cannot share it with new taxed work", () => {
    const company = testCompany();
    const old = `pipeline/${winDeal(company)}`;
    const id = draft(company, [{ ref: old }]);
    save(company, id, [...read(company, id).invoice.lines, taxed]);
    setTax(company, 1_000);
    const recent = `pipeline/${winDeal(company)}`;
    assert.throws(() => send(company, id), refusal("conflict"));
    const { version, lines } = read(company, id).invoice;
    const add = { id, version, work: [{ ref: recent }] };
    assert.throws(() => company.as("manager", "invoices.addWork", add), refusal("conflict"));
    save(company, id, lines.slice(0, 1));
    assert.throws(() => save(company, id, lines), refusal("conflict"));
    send(company, id);
    assert.equal(totalOf(company, draft(company, [{ ref: recent }])), 22_000);
  });

  test("is today's rate again once the quote is taken off the draft", () => {
    const company = testCompany();
    const id = draft(company, [{ ref: `pipeline/${winDeal(company)}` }]);
    setTax(company, 1_000);
    save(company, id, [taxed]);
    assert.equal(read(company, id).invoice.taxPercent, 1_000);
  });
});

test("billed hours show the invoice currency even when Invoices is later off", () => {
  const company = testCompany();
  const { as, customerId } = company;
  const values = { hourlyRateCents: 95_00, taxHours: false };
  as("owner", "base.saveModuleSettings", { id: "time", values });
  const job = { title: "Lights", customerId, billing: "actual" };
  const { id: jobId }: { id: string } = as("manager", "base.addJob", job);
  const hours = { jobId, day: "2026-03-09", hours: 100, note: "Repair" };
  const { id }: { id: string } = as("field", "time.log", hours);
  as("manager", "time.approve", { entries: [{ id, version: 1, charge: true }] });
  send(company, draft(company, [{ ref: `time/${id}` }]));
  moveCompany(company);
  for (const on of [true, false]) {
    if (!on) as("owner", "base.setModule", { id: "invoices", on });
    const { office }: { office: { billingCurrency: string } } = as("manager", "time.entry", { id });
    assert.equal(office.billingCurrency, "USD");
  }
});

test("a line says the year of its work when that is not the year of the invoice", () => {
  const company = testCompany();
  const values = { hourlyRateCents: 95_00, taxHours: false };
  company.as("owner", "base.saveModuleSettings", { id: "time", values });
  const job: { id: string } = company.as("manager", "base.addJob", {
    title: "Fix the lights",
    customerId: company.customerId,
    billing: "actual",
  });
  const work = (day: string): { ref: string } => {
    const hours = { jobId: job.id, day, hours: 100, note: "New breaker" };
    const { id }: { id: string } = company.as("field", "time.log", hours);
    company.as("manager", "time.approve", { entries: [{ id, version: 1, charge: true }] });
    return { ref: `time/${id}` };
  };
  const linesOf = (id: string) =>
    read(company, id).invoice.lines.map(({ description }) => description);

  const both = draft(company, [work("2025-12-30"), work("2026-03-09")]);
  const words = ["Tue, Dec 30, 2025: New breaker", "Mon, Mar 9: New breaker"];
  assert.deepEqual(linesOf(both), words);
  send(company, both);
  assert.deepEqual(linesOf(both), words);

  // Written on the last day of the year, and sent on the first of the next one.
  company.wait(296);
  const id = draft(company, [work("2026-12-30")]);
  assert.deepEqual(linesOf(id), ["Wed, Dec 30: New breaker"]);
  save(company, id, read(company, id).invoice.lines);
  company.wait(1);
  assert.deepEqual(linesOf(id), ["Wed, Dec 30, 2026: New breaker"]);
  send(company, id);
  assert.deepEqual(linesOf(id), ["Wed, Dec 30, 2026: New breaker"]);
  // What was sent never changes, however late it is read.
  company.wait(400);
  assert.deepEqual(linesOf(id), ["Wed, Dec 30, 2026: New breaker"]);
  assert.deepEqual(linesOf(both), words);
});

describe("a sent invoice", () => {
  test("gets the next number, and a deleted draft leaves no gap", () => {
    const company = testCompany();
    const first = sentInvoice(company);
    company.as("manager", "invoices.deleteDraft", { id: draft(company) });
    const second = sentInvoice(company);
    const numbers = [first, second].map((id) => read(company, id).invoice.number);
    assert.deepEqual(numbers, ["INV-1001", "INV-1002"]);
  });

  test("cannot be changed or deleted", () => {
    const company = testCompany();
    const id = sentInvoice(company);
    assert.throws(() => save(company, id, [LINE]), refusal("conflict"));
    const remove = () => company.as("manager", "invoices.deleteDraft", { id });
    assert.throws(remove, refusal("conflict"));
  });

  test("keeps the tax rate and the customer details of the day it was sent", () => {
    const company = testCompany();
    const id = draft(company);
    save(company, id, [{ ...LINE, taxable: true }]);
    send(company, id);
    const before = read(company, id).invoice;
    setTax(company, 2_000);
    const customer = { id: company.customerId, version: 1, name: "New Name" };
    company.as("owner", "base.editCustomer", customer);
    assert.deepEqual(read(company, id).invoice, before);
    // 1.5 hours at 95.00 is 142.50, and 8% of that is 11.40.
    assert.equal(before.balance.totalCents, 15_390);
  });

  test("keeps the sender and the currency of the day it was sent, and a draft does not", () => {
    const company = testCompany();
    const id = sentInvoice(company);
    const waiting = draft(company);
    save(company, waiting, [LINE]);
    const before = read(company, id).invoice;
    assert.equal(before.fromName, "Test Company");
    assert.equal(before.currency, "USD");
    moveCompany(company);
    assert.deepEqual(read(company, id).invoice, before);
    const { fromName, fromAddress, currency } = read(company, waiting).invoice;
    assert.deepEqual(
      [fromName, fromAddress, currency],
      ["Renamed Trading", "99 New Street", "EUR"],
    );
  });

  test("is paid, listed and added up in its own currency", () => {
    const company = testCompany();
    const id = sentInvoice(company);
    moveCompany(company);
    save(company, draft(company), [LINE]);
    sentInvoice(company);
    sentInvoice(company);
    assert.throws(() => pay(company, id, 99_999), {
      fields: { amountCents: "Only $142.50 is still owed." },
    });
    pay(company, id, 4_250);
    const listed: { currency: string }[] = company.as("manager", "invoices.invoices");
    assert.deepEqual(
      listed.map(({ currency }) => currency),
      ["EUR", "EUR", "EUR", "USD"],
    );
    const payments: { currency: string }[] = company.as("manager", "invoices.payments");
    assert.equal(payments[0]?.currency, "USD");
    const history: { text: string }[] = company.as("manager", "base.history", {
      ref: `invoices/${id}`,
    });
    assert.ok(history.some(({ text }) => text === "Recorded a payment of $42.50"));
    const today: { figures: { value: { label: string; value: number; currency?: string }[] }[] } =
      company.as("manager", "base.today");
    const owed = today.figures
      .flatMap(({ value }) => value)
      .filter(({ label }) => label === "Still owed to you")
      .map(({ value, currency }) => [currency, value]);
    assert.deepEqual(owed, [
      ["EUR", 28_500],
      ["USD", 10_000],
    ]);
  });

  test("cannot be sent empty or for nothing", () => {
    const company = testCompany();
    const id = draft(company);
    assert.throws(() => send(company, id), refusal("conflict"));
    save(company, id, [{ ...LINE, unitCents: 0 }]);
    assert.throws(() => send(company, id), refusal("conflict"));
  });
});

describe("a payment", () => {
  test("can be in parts, but never more than what is owed", () => {
    const company = testCompany();
    const id = sentInvoice(company);
    pay(company, id, 10_000);
    assert.equal(read(company, id).invoice.balance.state, "part");
    assert.throws(() => pay(company, id, 4_251), refusal("invalid"));
    pay(company, id, 4_250);
    assert.equal(read(company, id).invoice.balance.state, "paid");
    assert.throws(() => pay(company, id, 1), refusal("conflict"));
  });

  test("is refused on a draft, for nothing, and on a day still to come", () => {
    const company = testCompany();
    assert.throws(() => pay(company, draft(company), 100), refusal("conflict"));
    const id = sentInvoice(company);
    assert.throws(() => pay(company, id, 0), refusal("invalid"));
    assert.throws(() => pay(company, id, 100, "2026-03-11"), refusal("invalid"));
  });

  test("is refused on a day before the invoice was sent", () => {
    const company = testCompany();
    company.wait(1);
    const id = sentInvoice(company);
    company.wait(3);
    assert.throws(() => pay(company, id, 100, "1999-01-01"), refusal("invalid"));
    assert.throws(() => pay(company, id, 100, "2026-03-10"), refusal("invalid"));
    pay(company, id, 100, "2026-03-11");
  });

  test("is undone once, by a second entry that says why", () => {
    const company = testCompany();
    const id = sentInvoice(company);
    pay(company, id, 14_250);
    const [payment] = read(company, id).payments;
    const undo = (paymentId = payment?.id) =>
      company.as("manager", "invoices.undoPayment", { id: paymentId, reason: "It bounced" });
    const voidIt = () => company.as("manager", "invoices.voidInvoice", { id, reason: "Mistake" });
    assert.throws(voidIt, refusal("conflict"));
    undo();
    const { invoice, payments } = read(company, id);
    assert.deepEqual(
      payments.map(({ amountCents }) => amountCents),
      [14_250, -14_250],
    );
    assert.equal(invoice.balance.owedCents, 14_250);
    assert.throws(() => undo(), refusal("conflict"));
    assert.throws(() => undo(payments[1]?.id), refusal("conflict"));
    voidIt();
  });
});

test("an invoice is late from the day after it was due", () => {
  const invoice = { lines: [LINE], taxPercent: 0, state: "sent", dueOn: "2026-03-10" } as const;
  const lines = [...invoice.lines];
  const stateOn = (today: string) => balanceOf({ ...invoice, lines }, [], today).state;
  assert.deepEqual([stateOn("2026-03-10"), stateOn("2026-03-11")], ["sent", "late"]);
});

test("a finished fixed price job is on Today until an invoice bills its price", () => {
  const company = testCompany({ modules: allModules });
  const { as, customerId } = company;
  const left = (who: "manager" | "field" = "manager") => {
    type Part = { ref: string; text: string; detail: string };
    const { attention }: { attention: Part[] } = as(who, "base.today");
    return attention.filter(({ text }) => text.endsWith("has no invoice"));
  };
  const add = (title: string, billing: string): string => {
    const job: { id: string } = as("manager", "base.addJob", {
      ...{ title, customerId, billing, notes: "" },
    });
    return job.id;
  };
  const bill = (jobId: string, work: { ref: string }[] = []): string => {
    const input = { customerId, jobId, work };
    const { id }: { id: string } = as("manager", "invoices.addInvoice", input);
    return id;
  };

  // Nobody logged any hours, so only the job itself can tell.
  const jobId = add("Fix the lights", "fixed");
  as("manager", "base.setJobState", { id: add("By the hour", "actual"), state: "done" });
  winDeal(company);
  assert.deepEqual(left(), []);
  as("manager", "base.setJobState", { id: jobId, state: "done" });
  assert.deepEqual(
    left().map(({ ref, text, detail }) => [ref, text, detail]),
    [
      [
        `jobs/${jobId}`,
        "J-101 is done and has no invoice",
        "Fix the lights, fixed price. Start the invoice from the job",
      ],
    ],
  );
  assert.deepEqual(left("field"), []);

  // An invoice for extras alone does not bill the price.
  const cost: { id: string } = as("manager", "expenses.add", {
    ...{ receipt: "", title: "Lift", paidTo: "", day: "2026-03-10", amountCents: 80_00 },
    ...{ paidWith: "company", jobId, charge: true },
  });
  bill(jobId, [{ ref: `expenses/${cost.id}` }]);
  assert.equal(left().length, 1);

  const id = bill(jobId);
  save(company, id, [LINE]);
  assert.deepEqual(left(), []);
  send(company, id);
  assert.deepEqual(left(), []);
  const { version } = read(company, id).invoice;
  as("manager", "invoices.voidInvoice", { id, version, reason: "Wrong price" });
  assert.equal(left().length, 1);
});

describe("an invoice bills the price of a job only while it holds that price", () => {
  /** A finished fixed price job with approved hours, and both places that ask to bill it. */
  function finished() {
    const company = testCompany({ modules: allModules });
    const { as, customerId } = company;
    const addJob = (title: string): string => {
      const input = { title, customerId, billing: "fixed", notes: "" };
      return (as("manager", "base.addJob", input) as { id: string }).id;
    };
    const jobId = addJob("Fix the lights");
    const hours = { personId: null, jobId, day: "2026-03-10", hours: 400, note: "" };
    const entry: { id: string } = as("field", "time.log", hours);
    as("manager", "time.approve", { entries: [{ id: entry.id, version: 1, charge: true }] });
    const setState = (state: string) => as("manager", "base.setJobState", { id: jobId, state });
    setState("done");
    const bill = (forJob = jobId, work: { ref: string }[] = []): string => {
      const input = { customerId, jobId: forJob, work };
      return (as("manager", "invoices.addInvoice", input) as { id: string }).id;
    };
    /** Whether Today asks for an invoice, and whether To bill does. */
    const asked = () => {
      const { attention }: { attention: { ref: string }[] } = as("manager", "base.today");
      const { withoutQuote }: { withoutQuote: { jobId: string }[] } = as(
        "manager",
        "time.unbilled",
      );
      return [
        attention.some(({ ref }) => ref === `jobs/${jobId}`),
        withoutQuote.some((job) => job.jobId === jobId),
      ];
    };
    return { company, addJob, jobId, setState, bill, asked };
  }

  test("so an empty draft does not, and neither does one whose price was taken off", () => {
    const { company, bill, asked } = finished();
    assert.deepEqual(asked(), [true, true]);
    const id = bill();
    assert.deepEqual(asked(), [true, true]);
    save(company, id, [LINE]);
    assert.deepEqual(asked(), [false, false]);
    save(company, id, [{ ...LINE, unitCents: 0 }]);
    assert.deepEqual(asked(), [true, true]);
  });

  test("so a deleted draft and a voided invoice do not", () => {
    const { company, bill, asked } = finished();
    const first = bill();
    save(company, first, [LINE]);
    company.as("manager", "invoices.deleteDraft", { id: first });
    assert.deepEqual(asked(), [true, true]);
    const second = bill();
    save(company, second, [LINE]);
    send(company, second);
    assert.deepEqual(asked(), [false, false]);
    company.as("manager", "invoices.voidInvoice", { id: second, reason: "Wrong price" });
    assert.deepEqual(asked(), [true, true]);
  });

  test("so a job that is reopened and finished again is not asked for twice", () => {
    const { company, bill, setState, asked } = finished();
    save(company, bill(), [LINE]);
    setState("open");
    assert.deepEqual(asked(), [false, false]);
    setState("done");
    assert.deepEqual(asked(), [false, false]);
  });

  test("so extras do not, at any tax rate, or on the invoice of another job", () => {
    const { company, addJob, jobId, bill, asked } = finished();
    const cost: { id: string } = company.as("manager", "expenses.add", {
      ...{ receipt: "", title: "Lift", paidTo: "", day: "2026-03-10", amountCents: 80_00 },
      ...{ paidWith: "company", jobId, charge: true },
    });
    const id = bill(addJob("Another job"), [{ ref: `expenses/${cost.id}` }]);
    assert.deepEqual(asked(), [true, true]);
    const lines = read(company, id).invoice.lines.map(({ taxPercent: _, ...line }) => line);
    save(company, id, [...lines, LINE]);
    setTax(company, 0);
    assert.deepEqual(asked(), [true, true]);
  });
});

test("the guide counts an invoice as made once it holds the work", () => {
  const { engine, owner } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const run = <T>(operation: string, input: object = {}): T => {
    const [moduleId = "", name = ""] = operation.split(".");
    return engine.run(owner, moduleId, name, input, undefined, undefined, "USD") as T;
  };
  const id = "willow-lighting";
  const versionNow = () =>
    run<{ deal: { version: number; customerId: string } }>("pipeline.deal", { id }).deal;
  const { review } = run<{ review: string }>("pipeline.deal", { id });
  run("pipeline.sendQuote", { id, version: versionNow().version, review });
  const { jobId } = run<{ jobId: string }>("pipeline.winDeal", {
    id,
    version: versionNow().version,
  });
  const { customerId } = versionNow();
  const isMade = () =>
    run<{ text: string; done: boolean }[]>("base.guide").find(({ text }) =>
      text.startsWith("Create the invoice"),
    )?.done;
  run("invoices.addInvoice", { customerId, jobId, work: [] });
  assert.equal(isMade(), false);
  const { work } = run<{ work: { ref: string; cents: number }[] }>("invoices.work", { customerId });
  const ref = `pipeline/${id}`;
  const shownCents = work.find((item) => item.ref === ref)?.cents;
  run("invoices.addInvoice", { customerId, jobId, work: [{ ref, shownCents }] });
  assert.equal(isMade(), true);
});

test("field workers cannot see or change invoices", () => {
  const company = testCompany();
  const id = sentInvoice(company);
  for (const [name, input] of Object.entries({ invoices: {}, invoice: { id }, payments: {} })) {
    assert.throws(() => company.as("field", `invoices.${name}`, input), refusal("forbidden"));
  }
  const payment = { id, amountCents: 100, paidOn: "2026-03-10", method: "cash" };
  const tryToPay = () => company.as("field", "invoices.recordPayment", payment);
  assert.throws(tryToPay, refusal("forbidden"));
});

test("with Pipeline off, its work is not offered and lines can still be typed", () => {
  const company = testCompany();
  winDeal(company);
  company.as("owner", "base.setModule", { id: "pipeline", on: false });
  assert.deepEqual(unbilled(company), []);
  assert.equal(read(company, sentInvoice(company)).invoice.balance.totalCents, 14_250);
});

test("the sample has one invoice in every state and leaves two customers to bill", () => {
  const { engine, owner } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const all = engine.run(owner, "invoices", "invoices", {}) as {
    state: string;
    customerId: string;
  }[];
  assert.deepEqual(all.map(({ state }) => state).sort(), [
    ...["draft", "late", "paid", "part", "sent", "void"],
  ]);
  const billed = new Set(all.map(({ customerId }) => customerId));
  assert.ok(!billed.has("novak") && !billed.has("mill"));
});
