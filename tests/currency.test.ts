import assert from "node:assert/strict";
import { test } from "node:test";
import { moduleIds, refusal, sampleAt, storages, testCompany } from "./support.ts";

for (const [name, open] of Object.entries(storages)) {
  test(`${name}: a currency change needs the amounts seen, even with Expenses off`, () => {
    const { as, storage, customerId } = testCompany({ storage: open() });
    const { company }: { company: object } = as("owner", "base.start");
    const { id: jobId }: { id: string } = as("owner", "base.addJob", {
      title: "Repair",
      customerId,
      billing: "actual",
    });
    const add = () =>
      as("owner", "expenses.add", {
        title: "Permit",
        amountCents: 5000,
        day: "2026-03-10",
        paidWith: "company",
        charge: true,
        jobId,
      });
    add();
    const save = (currencyReview = "", currency = "EUR") =>
      as("owner", "base.saveCompany", { ...company, currency, currencyReview });
    assert.throws(() => save(), refusal("conflict"));
    as("owner", "base.setModule", { id: "expenses", on: false });
    assert.throws(() => save("yes"), refusal("conflict"));
    for (const role of ["field", "manager"] as const) {
      assert.throws(() => as(role, "base.currencyImpact"), refusal("forbidden"));
      assert.throws(
        () => as(role, "base.saveCompany", { ...company, currency: "EUR" }),
        refusal("forbidden"),
      );
    }
    const read = (): { review: string; example: number; counts: Record<string, number> } =>
      as("owner", "base.currencyImpact");
    const first = read();
    assert.equal(first.example, 5000);
    assert.deepEqual(first.counts, { Expenses: 1 });
    const answer = `${first.review}:EUR`;
    assert.throws(() => save(answer, "GBP"), refusal("conflict"));
    as("owner", "base.setModule", { id: "expenses", on: true });
    add();
    assert.throws(() => save(answer), refusal("conflict"));
    assert.equal(read().counts.Expenses, 2);
    save(`${read().review}:EUR`);
    const { company: now }: { company: object } = as("owner", "base.start");
    assert.deepEqual(now, { ...company, currency: "EUR", version: 2 });
    assert.match(JSON.stringify(storage.list("acme", "base_history")), /USD.*EUR.*not converted/);
  });
}

test("an empty company does not have to confirm the built-in defaults", () => {
  const { as } = testCompany();
  const { company }: { company: object } = as("owner", "base.start");
  as("owner", "base.saveCompany", { ...company, currency: "EUR" });
});

test("turning off every module still counts its work, drafts, prices and settings", () => {
  const { engine, owner } = sampleAt(new Date("2026-03-10T12:00:00Z"));
  const read = () => engine.run(owner, "base", "currencyImpact", {}) as { counts: object };
  const before = read();
  assert.deepEqual(before.counts, {
    "Draft quotes and estimates": 2,
    "Unbilled time entries": 3,
    Expenses: 5,
    "Draft invoices": 1,
    "Part costs": 5,
    "Part prices": 5,
    "Unbilled part uses": 6,
    "Other part uses": 3,
    Contracts: 7,
    "Time and billing: Hourly rate on invoices": 1,
  });
  for (const id of moduleIds) engine.run(owner, "base", "setModule", { id, on: false });
  assert.deepEqual(read(), before);
});

test("a different cost needs a new decision even with the same count and example", () => {
  const { as } = testCompany();
  const { company }: { company: object } = as("owner", "base.start");
  const costs = (yearlyCents: number, version: number) =>
    as("owner", "base.saveCosts", {
      version,
      rows: [
        { kind: "Hosting", yearlyCents: 12000 },
        { kind: "Payroll", yearlyCents },
      ],
    });
  costs(6000, 1);
  const { review, example }: { review: string; example: number } = as(
    "owner",
    "base.currencyImpact",
  );
  assert.equal(example, 12000);
  costs(7200, 2);
  assert.throws(
    () =>
      as("owner", "base.saveCompany", {
        ...company,
        currency: "EUR",
        currencyReview: `${review}:EUR`,
      }),
    refusal("conflict"),
  );
});

/** Hours approved at 95.00, on a job billed by the hour or at a fixed price. */
function approvedHours(billing: "actual" | "fixed", charge = true) {
  const company = testCompany();
  const { as, customerId } = company;
  const rate = (hourlyRateCents: number) =>
    as("owner", "base.saveModuleSettings", {
      id: "time",
      values: { hourlyRateCents, taxHours: false },
    });
  rate(9_500);
  const job: { id: string } = as("owner", "base.addJob", { title: "Repair", customerId, billing });
  const entry: { id: string } = as("field", "time.log", {
    jobId: job.id,
    day: "2026-03-10",
    hours: 200,
  });
  as("manager", "time.approve", { entries: [{ id: entry.id, version: 1, charge }] });
  // With a rate of 0 in Settings, only the hours themselves can raise the question.
  rate(0);
  return { ...company, ref: `time/${entry.id}` };
}

function asksAbout(as: ReturnType<typeof testCompany>["as"], counts: object) {
  const impact: { counts: object; review: string } = as("owner", "base.currencyImpact");
  assert.deepEqual(impact.counts, counts);
  const { company }: { company: object } = as("owner", "base.start");
  const save = (currencyReview: string) =>
    as("owner", "base.saveCompany", { ...company, currency: "EUR", currencyReview });
  assert.throws(() => save(""), refusal("conflict"));
  save(`${impact.review}:EUR`);
}

test("hours on a sent invoice are counted, because voiding it bills them again", () => {
  const { as, customerId, ref } = approvedHours("actual");
  const input = { customerId, jobId: null, work: [{ ref }] };
  const { id }: { id: string } = as("manager", "invoices.addInvoice", input);
  as("manager", "invoices.sendInvoice", { id });
  asksAbout(as, { "Billed hours": 1 });
});

test("hours on a fixed-price job are counted, because the job can be billed by the hour later", () => {
  const { as } = approvedHours("fixed");
  asksAbout(as, { "Hours on fixed-price jobs": 1 });
});

test("an approved rate counts even if the customer is not charged", () => {
  const { as } = approvedHours("actual", false);
  asksAbout(as, { "Hours not charged": 1 });
});
