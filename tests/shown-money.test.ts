import assert from "node:assert/strict";
import { test } from "node:test";
import type { Shape } from "../src/core/fields.ts";
import { Refusal } from "../src/core/refusal.ts";
import { exampleInput, operations } from "./operations.ts";
import { allModules, storages, testCompany } from "./support.ts";

const expense = { title: "Oil", day: "2026-03-10", amountCents: 9500, paidWith: "own" };
const line = { description: "Fan", quantity: 100, unitCents: 19000, taxable: false };
const rate = { id: "time", version: 1, values: { hourlyRateCents: 9500, taxHours: false } };
const older = /older version\. Nothing was saved\. Copy what you typed, then reload/;
const stale = /currency is now EUR\. Nothing was saved\. Check the amounts/;

for (const [store, open] of Object.entries(storages)) {
  for (const which of ["expense", "rate", "line", "company"]) {
    test(`${store}: a dollar ${which} arriving after the switch cannot save euros`, () => {
      const { as, engine, owner, storage, customerId } = testCompany({ storage: open() });
      const { company }: { company: object } = as("owner", "base.start");
      const blank: { id: string } = as("owner", "invoices.addInvoice", { customerId, work: [] });
      const save = (module: string, action: string, input: object) => () =>
        engine.run(owner, module, action, input, "sent-before-change", owner.personId, "USD");
      const submit = {
        expense: save("expenses", "add", expense),
        rate: save("base", "saveModuleSettings", rate),
        line: save("invoices", "saveDraft", { ...blank, version: 1, lines: [line], dueDays: 14 }),
        company: save("base", "saveCompany", { ...company, currency: "GBP" }),
      }[which];
      assert.ok(submit);
      as("owner", "base.saveCompany", { ...company, currency: "EUR" });
      const before = storage.list("acme", "base_history");
      assert.throws(submit, stale);
      assert.deepEqual(storage.list("acme", "base_history"), before);
      assert.deepEqual(storage.list("acme", "base_receipts"), []);
      assert.deepEqual(storage.list("acme", "expenses_costs"), []);
      assert.deepEqual(storage.find("acme", "invoices_invoices", blank.id)?.lines, []);
      assert.deepEqual(storage.find("acme", "base_modules", "time")?.settings, {});
      engine.run(
        owner,
        "base",
        "addCustomer",
        { name: "Oak", notes: "Ring twice" },
        undefined,
        undefined,
        "USD",
      );
    });
  }
}

const priced = (shape: Shape): boolean =>
  Object.values(shape).some(
    (field) => field.kind === "money" || (field.item && priced(field.item)),
  );
for (const { moduleId, name, input, isAction } of operations) {
  if (!isAction || !priced(input)) continue;
  test(`${moduleId}.${name}: check the currency before using any amount`, () => {
    const { engine, owner } = testCompany();
    for (const shown of [undefined, "", "EUR"]) {
      assert.throws(
        () =>
          engine.run(
            owner,
            moduleId,
            name,
            exampleInput(input, "example"),
            undefined,
            undefined,
            shown,
          ),
        shown === undefined ? older : /currency is now USD\. Nothing was saved/,
      );
    }
  });
}
for (const { schema } of allModules) {
  if (!priced(schema.settings)) continue;
  test(`${schema.id} settings: the values field carries money`, () => {
    const { engine, owner } = testCompany();
    const input = { id: schema.id, version: 1, values: exampleInput(schema.settings, "example") };
    for (const shown of [undefined, "EUR"]) {
      assert.throws(
        () => engine.run(owner, "base", "saveModuleSettings", input, undefined, undefined, shown),
        shown === undefined ? older : /currency is now USD/,
      );
    }
  });
}

test("a page of 0.1.0 is told to reload, unless its save already went through", () => {
  const { engine, owner, storage, customerId } = testCompany();
  const press = (module: string, action: string, input: object, key: string, shown?: string) =>
    engine.run(owner, module, action, input, key, owner.personId, shown);
  // It does not send the price it showed either. That must not hide the reason.
  const picked = { customerId, work: [{ ref: "time/one" }] };
  assert.throws(() => press("invoices", "addInvoice", picked, "old-page-picked"), older);
  assert.throws(() => press("expenses", "add", expense, "old-page-expense"), older);
  assert.deepEqual(storage.list("acme", "expenses_costs"), []);

  const saved = press("expenses", "add", expense, "saved-before-update", "USD");
  assert.deepEqual(press("expenses", "add", expense, "saved-before-update"), saved);
  const corrected = { ...expense, amountCents: 9900 };
  assert.throws(
    () => press("expenses", "add", corrected, "saved-before-update"),
    /Your first try was saved/,
  );
  assert.equal(storage.list("acme", "expenses_costs").length, 1);
});

test("a payment follows the sent invoice, not today's company", () => {
  const { as, engine, owner, customerId } = testCompany();
  const draft: { id: string } = as("owner", "invoices.addInvoice", { customerId, work: [] });
  as("owner", "invoices.saveDraft", { ...draft, version: 1, lines: [line], dueDays: 14 });
  as("owner", "invoices.sendInvoice", draft);
  const { company }: { company: object } = as("owner", "base.start");
  as("owner", "base.saveCompany", { ...company, currency: "EUR" });
  const payment = { ...draft, version: 3, amountCents: 9500, paidOn: expense.day, method: "cash" };
  const pay = (shown: string) =>
    engine.run(owner, "invoices", "recordPayment", payment, undefined, undefined, shown);
  assert.throws(() => pay("EUR"), /currency is now USD/);
  pay("USD");
});

/* A page from 0.1.0 names no currency and knows no newer fields. */
for (const [store, open] of Object.entries(storages)) {
  const start = () => {
    const company = testCompany({ storage: open() });
    const { engine, owner } = company;
    const older = (path: string, input: object, key: string) => () => {
      const [module = "", action = ""] = path.split(".");
      return engine.run(owner, module, action, input, key, owner.personId);
    };
    return { ...company, older };
  };

  test(`${store}: an older page that misses a field is told to reload, field by field`, () => {
    const { as, customerId, owner, older } = start();
    const deal: { id: string } = as("owner", "pipeline.addDeal", {
      customerId,
      title: "Air",
      ownerId: owner.personId,
    });
    assert.throws(older("pipeline.sendQuote", { ...deal, version: 1 }, "older-quote"), (error) => {
      assert.ok(error instanceof Refusal);
      assert.match(error.message, /older version\. Nothing was saved/);
      assert.deepEqual(Object.keys(error.fields), ["id", "version"]);
      return true;
    });
    // What the person can put right on that page is still said as it is.
    assert.throws(older("base.addCustomer", { name: "" }, "older-name"), /another look/);
  });

  test(`${store}: an older page that tries a saved press again hears that it was saved`, () => {
    const { as, customerId, older, storage } = start();
    const input = { customerId, work: [] };
    const key = "older-saved-press";
    const draft: { id: string } = as("owner", "invoices.addInvoice", input, key);
    const before = storage.list("acme", "invoices_invoices");
    assert.deepEqual(older("invoices.addInvoice", input, key)(), draft);
    // As 0.1.0 sent it, without the price that the page shows now.
    const without = { customerId, work: [{ ref: 7 }] };
    assert.throws(older("invoices.addInvoice", without, key), (error) => {
      assert.ok(error instanceof Refusal);
      assert.match(error.message, /^Your first try was saved: .+Nothing more was saved now\./);
      assert.equal(error.about.ref, `invoices/${draft.id}`);
      return true;
    });
    assert.deepEqual(storage.list("acme", "invoices_invoices"), before);
  });
}
