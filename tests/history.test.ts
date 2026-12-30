/* The History page: every line says which record it is about, to the one who may read it all. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { refusal, sampleAt, type TestCompany, testCompany } from "./support.ts";

interface Entry {
  ref: string;
  text: string;
  about: string;
}

function allHistory(company: TestCompany): Entry[] {
  return company.as("owner", "base.history", { ref: null });
}

function addDeal({ as, customerId, owner }: TestCompany, title: string): string {
  const deal = { title, customerId, ownerId: owner.personId };
  const { id }: { id: string } = as("manager", "pipeline.addDeal", deal);
  return id;
}

test("two lines with the same words name two records", () => {
  const company = testCompany();
  addDeal(company, "New lights");
  addDeal(company, "New panel");
  const added = allHistory(company).filter(({ text }) => text === "Added the deal");
  assert.deepEqual(
    added.map(({ about }) => about),
    ["New panel", "New lights"],
  );
});

test("the name is left out when the line already says it", () => {
  const company = testCompany();
  const [line] = allHistory(company).filter(({ ref }) => ref.startsWith("customers/"));
  assert.equal(line?.text, "Added customer First Customer");
  assert.equal(line.about, "");
  assert.ok(allHistory(company).every(({ ref, about }) => !ref.startsWith("people/") || !about));
});

test("a record is still named while its module is off, and a deleted one is said to be deleted", () => {
  const company = testCompany();
  addDeal(company, "New lights");
  const { customerId } = company;
  const { id }: { id: string } = company.as("manager", "invoices.addInvoice", {
    customerId,
    work: [],
  });
  const aboutOf = (words: string) => allHistory(company).find(({ text }) => text === words)?.about;
  company.as("manager", "invoices.deleteDraft", { id, version: 1 });
  company.as("owner", "base.setModule", { id: "pipeline", on: false });
  assert.equal(aboutOf("Added the deal"), "New lights");
  assert.equal(aboutOf("Started an invoice for First Customer"), "Deleted record");
});

test("in the made-up company every line names its record", () => {
  const { engine, owner } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const lines = engine.run(owner, "base", "history", { ref: null }) as Entry[];
  const approved = lines.filter(({ text }) => text === "Approved, charged to the customer");
  assert.ok(approved.length > 1);
  assert.equal(new Set(approved.map(({ about }) => about)).size, approved.length);
});

test("one change that is written on two records can be told apart", () => {
  const { engine, owner } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const lines = engine.run(owner, "base", "history", { ref: null }) as Entry[];
  const aboutOf = (start: string) => lines.find(({ ref }) => ref.startsWith(start))?.about ?? "";
  assert.match(aboutOf("scheduling/"), /^Visit for J-\d+ /);
  assert.match(aboutOf("inventory/order-filter"), /^Order for 24 x Air filter/);
  for (const { ref, text, about } of lines) {
    const same = lines.filter((line) => line.text === text && line.about === about);
    assert.deepEqual([...new Set(same.map((line) => line.ref))], [ref], text);
  }
});

test("only who may read all of it gets the names", () => {
  const { as } = testCompany();
  assert.throws(() => as("manager", "base.history", { ref: null }), refusal("forbidden"));
  assert.throws(() => as("field", "base.history", { ref: null }), refusal("forbidden"));
});
