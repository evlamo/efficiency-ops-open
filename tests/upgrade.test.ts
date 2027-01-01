/* Data that version 0.1.0 really wrote, opened by this version. */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type TestContext, test } from "node:test";
import { createEngine } from "../src/core/engine.ts";
import { openData } from "../src/server/data.ts";
import { allModules } from "./support.ts";

const OLD = readFileSync(new URL("data/version-0.1.0.sql", import.meta.url), "utf8");

const OLD_SENDER = {
  fromName: "Marlpit Electric",
  fromAddress: "1 Old Street",
  fromPhone: "555 0100",
  fromEmail: "office@example.com",
  currency: "USD",
};

function oldFolder(t: TestContext): string {
  const folder = mkdtempSync(join(tmpdir(), "upgrade-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const db = new DatabaseSync(join(folder, "company.db"));
  db.exec(OLD);
  db.close();
  t.mock.method(console, "log", () => {});
  return folder;
}

function open(t: TestContext, folder: string) {
  const { db, storage } = openData(folder, allModules);
  t.after(() => db.isOpen && db.close());
  const engine = createEngine({
    modules: allModules,
    storage,
    clock: () => new Date("2026-04-10T14:00:00Z"),
  });
  const [owner] = storage.list("acme", "base_people", { role: "owner" });
  const who = { companyId: "acme", personId: owner?.id ?? "" };
  const run = (moduleId: string, name: string, input: object = {}) =>
    engine.run(
      who,
      moduleId,
      name,
      input,
      undefined,
      undefined,
      String(storage.find("acme", "base_company", "company")?.currency),
    ) as never;
  return { db, storage, run };
}

const senderIn = (row: object) =>
  Object.fromEntries(Object.entries(row).filter(([name]) => name in OLD_SENDER));

test("what was already sent keeps the sender and currency it has at the upgrade", (t) => {
  const folder = oldFolder(t);
  const { db, storage, run } = open(t, folder);
  assert.equal(readdirSync(join(folder, "backups")).length, 1, "the old file is kept");

  // Every change is in the history, also the one that an update makes.
  const linesOf = (ref: string): { text: string; personName: string }[] =>
    run("base", "history", { ref });
  for (const { id, state, number } of storage.list("acme", "invoices_invoices")) {
    const [line] = linesOf(`invoices/${id}`);
    const isFilled = line?.personName === "Update";
    assert.equal(isFilled, state !== "draft", String(number));
    if (isFilled) {
      assert.equal(
        line?.text,
        "Kept the company details and currency that Settings had on this day: Marlpit Electric, USD",
      );
    }
  }
  const updates = storage.list("acme", "base_history", { personName: "Update" }).length;

  const start: { company: object } = run("base", "start");
  const renamed = { name: "Renamed Trading", address: "99 New Street", currency: "EUR" };
  const update = { ...start.company, ...renamed, phone: "", email: "" };
  assert.throws(() => run("base", "saveCompany", update), /amounts will change currency/);
  const { review }: { review: string } = run("base", "currencyImpact");
  run("base", "saveCompany", { ...update, currencyReview: `${review}:EUR` });

  const invoices: { id: string; number: string }[] = run("invoices", "invoices");
  assert.equal(invoices.length, 4);
  for (const { id, number } of invoices) {
    const { invoice }: { invoice: object } = run("invoices", "invoice", { id });
    const sender = number
      ? OLD_SENDER
      : {
          fromName: "Renamed Trading",
          fromAddress: "99 New Street",
          fromPhone: "",
          fromEmail: "",
          currency: "EUR",
        };
    assert.deepEqual(senderIn(invoice), sender, number || "the draft");
  }
  const [sent] = storage.list("acme", "pipeline_deals", { stage: "quoted" });
  assert.deepEqual(senderIn(sent ?? {}), OLD_SENDER);
  assert.equal(sent?.quoteTitle, sent?.title);
  const customer = storage.find("acme", "base_customers", String(sent?.customerId));
  assert.ok(customer);
  assert.deepEqual(
    [sent?.toName, sent?.toContact, sent?.toAddress],
    [customer.name, customer.contact, customer.address],
  );
  assert.equal(sent?.taxName, "Sales tax");
  assert.match(String(sent?.terms), /^Prices are good/);
  assert.match(
    linesOf(`pipeline/${sent?.id}`)[0]?.text ?? "",
    /^Kept the company details, tax name/,
  );
  db.close();

  // Starting again finds nothing to fill, so a later change of the company stays out of old papers.
  const again = open(t, folder);
  const [paid] = again.storage.list("acme", "invoices_invoices", { number: "INV-1001" });
  assert.deepEqual(senderIn(paid ?? {}), OLD_SENDER);
  assert.equal(readdirSync(join(folder, "backups")).length, 1);
  assert.equal(
    again.storage.list("acme", "base_history", { personName: "Update" }).length,
    updates,
  );
});

test("an upgrade that fails halfway leaves the old file as it was", (t) => {
  const folder = oldFolder(t);
  const broken = allModules.map((module) =>
    module.schema.id === "invoices"
      ? {
          ...module,
          fills: {
            invoices: () => {
              throw new Error("the disk is gone");
            },
          },
        }
      : module,
  );
  assert.throws(() => openData(folder, broken), /the disk is gone/);
  const file = new DatabaseSync(join(folder, "company.db"));
  const columns = file.prepare("PRAGMA table_info(invoices_invoices)").all();
  file.close();
  assert.ok(!columns.some(({ name }) => name === "currency"));
  const { storage } = open(t, folder);
  const [paid] = storage.list("acme", "invoices_invoices", { number: "INV-1001" });
  assert.deepEqual(senderIn(paid ?? {}), OLD_SENDER);
});
