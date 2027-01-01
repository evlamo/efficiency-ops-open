import assert from "node:assert/strict";
import { test } from "node:test";
import type { Storage } from "../src/core/storage.ts";
import { storages, testCompany } from "./support.ts";

function hours(storage: Storage, initial = 0) {
  const { as, customerId } = testCompany({ storage });
  const act = (name: string, input: object = {}) => as("owner", name, input);
  const rate = (hourlyRateCents: number) =>
    act("base.saveModuleSettings", { id: "time", values: { hourlyRateCents, taxHours: false } });
  const toggle = (id: string, on: boolean) => act("base.setModule", { id, on });
  const job: { id: string } = act("base.addJob", {
    customerId,
    title: "Repair",
    billing: "actual",
  });
  const entry: { id: string } = as("field", "time.log", {
    jobId: job.id,
    hours: 200,
    day: "2026-03-10",
  });
  if (initial) rate(initial);
  act("time.approve", { entries: [{ ...entry, version: 1, charge: true }] });
  const office = (): { billing: object | null; billingCurrency: string } => {
    const read: { office: ReturnType<typeof office> } = act("time.entry", entry);
    return read.office;
  };
  const workRef = `time/${entry.id}`;
  const bill = (): { id: string } =>
    act("invoices.addInvoice", { customerId, work: [{ ref: workRef }] });
  const amount = (currency: string, rateCents: number | null, amountCents: number) => {
    const shown = office();
    assert.deepEqual(
      [shown.billingCurrency, shown.billing],
      [currency, { rateCents, amountCents }],
    );
  };
  const total = (paper: { id: string }) => {
    const { invoice }: { invoice: { balance: { totalCents: number }; currency: string } } = act(
      "invoices.invoice",
      paper,
    );
    return [invoice.currency, invoice.balance.totalCents];
  };
  return { as, act, rate, toggle, bill, amount, total, office, entry, workRef, customerId };
}

/** What version 0.1.0 left behind: hours on an invoice, and no rate of their own. */
function forgetRate(storage: Storage, id: string) {
  const row = storage.find("acme", "time_entries", id);
  assert.equal(row?.rateCents, 9500);
  storage.replace("acme", "time_entries", { ...row, id, rateCents: null } as never);
}

for (const [store, open] of Object.entries(storages)) {
  test(`${store}: two hours approved without a rate keep the $190 sent invoice and ask before rebilling`, () => {
    const { act, rate, bill, amount, total, toggle } = hours(open());
    rate(9500);
    const paper = bill();
    act("invoices.sendInvoice", paper);
    assert.deepEqual(total(paper), ["USD", 19000]);
    rate(0);
    const { company }: { company: object } = act("base.start");
    const change = (currencyReview = "") =>
      act("base.saveCompany", { ...company, currency: "EUR", currencyReview });
    assert.throws(() => change(), /amounts will change currency/);
    toggle("time", false);
    toggle("invoices", false);
    const impact: { review: string; counts: object; example: number } = act("base.currencyImpact");
    assert.deepEqual(impact.counts, { "Billed hours": 1 });
    assert.equal(impact.example, 19000);
    change(`${impact.review}:EUR`);
    toggle("time", true);
    rate(13300);
    amount("USD", 9500, 19000);
    toggle("invoices", true);
    amount("USD", 9500, 19000);
    assert.deepEqual(total(paper), ["USD", 19000]);
    toggle("time", false);
    act("invoices.voidInvoice", { ...paper, reason: "New invoice" });
    toggle("time", true);
    amount("EUR", 9500, 19000);
    assert.deepEqual(total(bill()), ["EUR", 19000]);
    assert.deepEqual(total(paper), ["USD", 19000]);
  });

  test(`${store}: changing the rate to €133 cannot make $190 turn into $266`, () => {
    const { act, rate, bill, amount, total } = hours(open());
    rate(9500);
    const paper = bill();
    act("invoices.sendInvoice", paper);
    rate(0);
    const { company }: { company: object } = act("base.start");
    const { review }: { review: string } = act("base.currencyImpact");
    act("base.saveCompany", { ...company, currency: "EUR", currencyReview: `${review}:EUR` });
    rate(13300);
    assert.deepEqual(total(paper), ["USD", 19000]);
    amount("USD", 9500, 19000);
  });

  test(`${store}: a picked price changes before a new or existing draft takes it`, () => {
    const { act, rate, workRef, customerId, bill, total } = hours(open());
    rate(9500);
    const work = [{ ref: workRef, shownCents: 19000 }];
    const blank: { id: string } = act("invoices.addInvoice", { customerId, work: [] });
    rate(13300);
    assert.throws(() => act("invoices.addInvoice", { customerId, work }), /price changed/);
    assert.throws(() => act("invoices.addWork", { ...blank, version: 1, work }), /price changed/);
    assert.deepEqual(total(bill()), ["USD", 26600]);
  });

  test(`${store}: hours on a line made free come back at the rate they were billed at`, () => {
    const { act, rate, workRef, bill, amount, total } = hours(open());
    rate(9500);
    const draft = bill();
    act("invoices.saveDraft", {
      ...draft,
      version: 1,
      dueDays: 14,
      lines: [{ description: "No charge", workRef, quantity: 200, unitCents: 0, taxable: false }],
    });
    amount("USD", 0, 0);
    act("invoices.deleteDraft", draft);
    rate(13300);
    amount("USD", 9500, 19000);
    assert.deepEqual(total(bill()), ["USD", 19000]);
  });

  for (const [what, quantity, unitCents] of [
    ["$190 flat", 100, 19000],
    ["$250 flat", 100, 25000],
    ["a credit", 100, -5000],
  ] as const) {
    for (const release of ["void", "delete"]) {
      for (const from of ["this version", "0.1.0"]) {
        test(`${store}: ${what}, ${release}, billed by ${from}: two hours come back at their own price`, () => {
          const storage = open();
          const { act, rate, bill, amount, total, entry, workRef } = hours(storage);
          rate(9500);
          const paper = bill();
          if (from === "0.1.0") forgetRate(storage, entry.id);
          const line = { description: "Job", workRef, quantity, unitCents, taxable: false };
          const more = { ...line, workRef: null, unitCents: 9000 };
          const lines = unitCents < 0 ? [line, more] : [line];
          act("invoices.saveDraft", { ...paper, version: 1, dueDays: 14, lines });
          amount("USD", null, unitCents);
          if (release === "void") {
            act("invoices.sendInvoice", paper);
            act("invoices.voidInvoice", { ...paper, reason: "Mistake" });
          } else act("invoices.deleteDraft", paper);
          if (from === "0.1.0") rate(13300);
          const [cents, all] = from === "0.1.0" ? [13300, 26600] : [9500, 19000];
          amount("USD", cents, all);
          assert.deepEqual(total(bill()), ["USD", all]);
        });
      }
    }
  }

  test(`${store}: two entries put on one line come back as their own two prices`, () => {
    const { act, rate, as, bill, entry, workRef, customerId } = hours(open());
    const mine: { entry: { jobId: string } } = act("time.entry", entry);
    const log = { jobId: mine.entry.jobId, hours: 200, day: "2026-03-10" };
    const other: { id: string } = as("field", "time.log", log);
    act("time.approve", { entries: [{ ...other, version: 1, charge: true }] });
    rate(9500);
    const refs = [workRef, `time/${other.id}`];
    const paper: { id: string } = act("invoices.addInvoice", {
      customerId,
      work: refs.map((ref) => ({ ref })),
    });
    const line = { description: "All", workRef, quantity: 100, unitCents: 38000, taxable: false };
    act("invoices.saveDraft", { ...paper, version: 1, dueDays: 14, lines: [line] });
    act("invoices.deleteDraft", paper);
    rate(13300);
    const { work }: { work: { ref: string; cents: number }[] } = act("invoices.work", {
      customerId,
    });
    assert.deepEqual(
      work.map(({ cents }) => cents),
      [19000, 19000],
    );
    bill();
  });

  test(`${store}: hours of 0.1.0 show the sent line, and use Settings once they are free`, () => {
    const storage = open();
    const { act, rate, bill, amount, entry } = hours(storage);
    rate(9500);
    const paper = bill();
    forgetRate(storage, entry.id);
    act("invoices.sendInvoice", paper);
    rate(13300);
    amount("USD", 9500, 19000);
    act("invoices.voidInvoice", { ...paper, reason: "Mistake" });
    amount("USD", 13300, 26600);
  });

  test(`${store}: two visits of 0.1.0 joined on one line are not counted twice after a void`, () => {
    const storage = open();
    const { act, rate, as, entry, workRef, customerId } = hours(storage);
    const mine: { entry: { jobId: string } } = act("time.entry", entry);
    const log = { jobId: mine.entry.jobId, hours: 200, day: "2026-03-10" };
    const other: { id: string } = as("field", "time.log", log);
    act("time.approve", { entries: [{ ...other, version: 1, charge: true }] });
    rate(9500);
    const work = [{ ref: workRef }, { ref: `time/${other.id}` }];
    const paper: { id: string } = act("invoices.addInvoice", { customerId, work });
    for (const { id } of [entry, other]) forgetRate(storage, id);
    // Same number of hours as one of the visits, and the price of both.
    const line = { description: "Both", workRef, quantity: 200, unitCents: 19000, taxable: false };
    act("invoices.saveDraft", { ...paper, version: 1, dueDays: 14, lines: [line] });
    act("invoices.sendInvoice", paper);
    act("invoices.voidInvoice", { ...paper, reason: "Mistake" });
    const offered: { work: { cents: number }[] } = act("invoices.work", { customerId });
    assert.deepEqual(
      offered.work.map(({ cents }) => cents),
      [19000, 19000],
    );
  });

  for (const initial of [0, 9500]) {
    for (const release of ["remove", "delete", "void"]) {
      test(`${store}: edited line, ${release}, reopen (approved rate ${initial})`, () => {
        const storage = open();
        const { act, rate, bill, amount, office, entry, workRef } = hours(storage, initial);
        rate(9500);
        const paper = bill();
        rate(13300);
        amount("USD", 9500, 19000);
        const line = { description: "Labor", quantity: 150, unitCents: 8000, taxable: false };
        const edit = (version: number, ref: string | null) =>
          act("invoices.saveDraft", {
            ...paper,
            version,
            lines: [{ ...line, workRef: ref }],
            dueDays: 14,
          });
        edit(1, workRef);
        amount("USD", null, 12000);
        if (release === "remove") edit(2, null);
        if (release === "delete") act("invoices.deleteDraft", paper);
        if (release === "void") {
          act("invoices.sendInvoice", paper);
          amount("USD", null, 12000);
          act("invoices.voidInvoice", { ...paper, reason: "Mistake" });
        }
        amount("USD", 9500, 19000);
        const version = storage.find("acme", "time_entries", entry.id)?.version;
        act("time.reopen", { ...entry, version, reason: "Review" });
        assert.equal(office().billing, null);
        act("time.approve", {
          entries: [{ ...entry, version: Number(version) + 1, charge: true }],
        });
        amount("USD", 13300, 26600);
      });
    }
  }
}
