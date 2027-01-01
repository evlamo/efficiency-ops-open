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

test("a changed customer or job keeps the old value next to the new one", () => {
  const company = testCompany();
  const { as, customerId: id } = company;
  const details = { name: "First Customer", contact: "", email: "", notes: "" };
  const before = { ...details, phone: "555 0100", address: "1 Old Street\nTown" };
  as("manager", "base.editCustomer", { ...before, id, version: 1 });
  const now = { ...before, id, phone: "555 0199", address: "" };
  as("manager", "base.editCustomer", { ...now, version: 2 });
  const last = () => allHistory(company)[0]?.text;
  assert.equal(
    last(),
    'Changed the details of First Customer. Phone was "555 0100", is now "555 0199". ' +
      'Address was "1 Old Street\nTown", is now blank',
  );
  as("manager", "base.editCustomer", { ...now, version: 3 });
  assert.equal(last(), "Saved First Customer without a change");

  const second: { id: string } = as("manager", "base.addCustomer", { name: "Second Customer" });
  const job = { title: "New lights", customerId: id, billing: "actual", notes: "" };
  const { id: jobId }: { id: string } = as("manager", "base.addJob", job);
  as("manager", "base.editJob", {
    ...{ ...job, id: jobId, title: "New panel" },
    ...{ customerId: second.id, billing: "fixed", version: 1 },
  });
  assert.equal(
    last(),
    'Changed the details of J-101. Title was "New lights", is now "New panel". ' +
      'Customer was "First Customer", is now "Second Customer". ' +
      'Billing was "Time and materials", is now "Fixed price"',
  );

  // The notes are only for the office, so what they were is too.
  const ref = `customers/${id}`;
  assert.throws(() => as("field", "base.history", { ref }), refusal("missing"));
});

test("the end of a long note is kept on both sides of a change", () => {
  const company = testCompany();
  const { as, customerId: id } = company;
  const start = "Paperwork. ".repeat(150);
  const notes = [`${start}Call 555-0100`, `${start}Call 555-0101`];
  for (const [index, note] of notes.entries()) {
    as("manager", "base.editCustomer", { id, version: index + 1, name: "Pond", notes: note });
  }
  for (const note of notes) assert.ok(allHistory(company)[0]?.text.includes(note));
});

test("a page that is behind says what changed in a few words, however long the new notes are", () => {
  const { as, customerId: id } = testCompany();
  const details = { name: "First Customer", contact: "", email: "", phone: "", address: "", id };
  as("manager", "base.editCustomer", { ...details, notes: "Ring twice. ".repeat(80), version: 1 });
  assert.throws(
    () => as("owner", "base.editCustomer", { ...details, notes: "", version: 1 }),
    (error: Error) =>
      /Mina Manager: Changed the details/.test(error.message) && error.message.length < 400,
  );
});

test("the owner can go back to the first line of a long history", () => {
  const company = testCompany();
  const { as, customerId: id } = company;
  for (let index = 0; index < 320; index += 1) {
    const customer = { name: `Name ${index}`, contact: "", email: "", phone: "", address: "" };
    as("manager", "base.editCustomer", { ...customer, notes: "", id, version: index + 1 });
  }
  const { length } = allHistory(company);
  assert.equal(length, 300);
  const more: Entry[] = as("owner", "base.history", { ref: null, count: 600 });
  assert.ok(more.length > 320);
  assert.deepEqual(more.slice(0, 300), allHistory(company));
  assert.ok(more.some(({ text }) => text === "Added customer First Customer"));
});
