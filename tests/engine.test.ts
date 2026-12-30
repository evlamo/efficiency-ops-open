import assert from "node:assert/strict";
import { describe, test } from "node:test";
import baseModule from "../src/core/base/module.ts";
import { type AnyModule, defineModule, defineSchema } from "../src/core/contract.ts";
import { id, money, text } from "../src/core/fields.ts";
import { Refusal } from "../src/core/refusal.ts";
import { checkModules } from "../src/core/registry.ts";
import { refusal, testCompany } from "./support.ts";

const notes = defineSchema({
  id: "notes",
  name: "Notes",
  summary: "A tiny module for these tests.",
  order: 1,
  uses: [],
  permissions: {
    see: { label: "See notes", roles: ["owner", "manager"] },
    clear: { label: "Clear notes", roles: ["owner"] },
  },
  settings: { limitCents: money("Limit", { initial: 500 }) },
  tables: { notes: { text: text("Text") } },
});

const notesModule: AnyModule = defineModule({
  schema: notes,
  queries: {
    all: notes.query({ permission: "see", input: {}, run: (ctx) => ctx.tables.notes.list() }),
    limit: notes.query({ permission: "see", input: {}, run: (ctx) => ctx.settings.limitCents }),
    sneaky: notes.query({
      permission: "see",
      input: {},
      run: (ctx) => ctx.tables.notes.add({ text: "from a query" }),
    }),
  },
  actions: {
    add: notes.action({
      permission: "see",
      input: { text: text("Text") },
      run(ctx, input) {
        const note = ctx.tables.notes.add(input);
        ctx.history(`notes/${note.id}`, "Added a note");
        return { id: note.id };
      },
    }),
    forgetHistory: notes.action({
      permission: "see",
      input: {},
      run: (ctx) => ctx.tables.notes.add({ text: "no history" }),
    }),
    failLate: notes.action({
      permission: "see",
      input: {},
      run(ctx) {
        ctx.tables.notes.add({ text: "half done" });
        ctx.history("notes/x", "Half done");
        ctx.nextNumber("numbers", 1);
        throw new Refusal("conflict", "Changed my mind");
      },
    }),
    claim: notes.action({
      permission: "clear",
      input: { ref: id("Work"), holder: id("Holder") },
      run(ctx, { ref, holder }) {
        ctx.claims.take(ref, holder);
      },
    }),
  },
  lists: {
    attention: (ctx) =>
      ctx.tables.notes
        .list()
        .map((note) => ({ ref: `notes/${note.id}`, text: note.text, detail: "", tone: "info" })),
  },
});

const company = (on = ["notes"]) => testCompany({ modules: [baseModule, notesModule], on });

describe("the engine", () => {
  test("refuses a role without the permission", () => {
    const { as } = company();
    assert.throws(() => as("field", "notes.all"), refusal("forbidden"));
    assert.throws(
      () => as("manager", "notes.claim", { ref: "a", holder: "b" }),
      refusal("forbidden"),
    );
  });

  test("answers as if a module that is off were not there, and keeps its data", () => {
    const { as } = company();
    as("owner", "notes.add", { text: "keep me" });
    as("owner", "base.setModule", { id: "notes", on: false });
    assert.throws(() => as("owner", "notes.all"), refusal("missing"));
    const today: { attention: unknown[] } = as("owner", "base.today");
    assert.deepEqual(today.attention, []);
    as("owner", "base.setModule", { id: "notes", on: true });
    const all: unknown[] = as("owner", "notes.all");
    assert.equal(all.length, 1);
  });

  test("refuses unknown names, also ones every object has", () => {
    const { as } = company();
    for (const name of ["notes.nothing", "notes.toString", "nothing.all", "notes.constructor"]) {
      assert.throws(() => as("owner", name), refusal("missing"));
    }
  });

  test("undoes all of a failed action, numbers included", () => {
    const { as, storage } = company();
    assert.throws(() => as("owner", "notes.failLate"), refusal("conflict"));
    assert.deepEqual(storage.list("acme", "notes_notes"), []);
    assert.equal(storage.find("acme", "base_counters", "notes.numbers"), undefined);
  });

  test("does not let a query write, or an action skip history", () => {
    const { as, storage } = company();
    assert.throws(() => as("owner", "notes.sneaky"), /Only actions/);
    assert.throws(() => as("owner", "notes.forgetHistory"), /without writing history/);
    assert.deepEqual(storage.list("acme", "notes_notes"), []);
  });

  test("does a repeated request once", () => {
    const { as, storage } = company();
    const first = as("owner", "notes.add", { text: "once" }, "key-1");
    const second = as("owner", "notes.add", { text: "once" }, "key-1");
    assert.deepEqual(first, second);
    assert.equal(storage.list("acme", "notes_notes").length, 1);
    assert.throws(() => as("manager", "notes.add", { text: "x" }, "key-1"), refusal("conflict"));
  });

  test("lets one record hold a piece of work", () => {
    const { as } = company();
    as("owner", "notes.claim", { ref: "time/1", holder: "invoices/1" });
    as("owner", "notes.claim", { ref: "time/1", holder: "invoices/1" });
    const other = { ref: "time/1", holder: "invoices/2" };
    assert.throws(() => as("owner", "notes.claim", other), refusal("conflict"));
  });

  test("uses saved settings, and checks them first", () => {
    const { as } = company();
    assert.equal(as("owner", "notes.limit"), 500);
    const save = (limitCents: unknown) =>
      as("owner", "base.saveModuleSettings", { id: "notes", values: { limitCents } });
    assert.throws(() => save("a lot"), refusal("invalid"));
    save(900);
    assert.equal(as("owner", "notes.limit"), 900);
  });

  test("lets a person who was removed do nothing", () => {
    const { as } = company();
    const people: { id: string; role: string; version: number }[] = as("owner", "base.people");
    const manager = people.find(({ role }) => role === "manager");
    as("owner", "base.editPerson", { ...manager, active: false });
    assert.throws(() => as("manager", "base.start"), refusal("signedOut"));
  });

  test("always keeps one active owner", () => {
    const { as } = company();
    const people: { id: string; role: string; version: number }[] = as("owner", "base.people");
    const owner = people.find(({ role }) => role === "owner");
    const demote = () => as("owner", "base.editPerson", { ...owner, role: "manager" });
    assert.throws(demote, refusal("conflict"));
  });

  test("refuses an edit based on an old version", () => {
    const { as, customerId } = company();
    as("owner", "base.editCustomer", { id: customerId, version: 1, name: "New name" });
    const late = { id: customerId, version: 1, name: "Late name" };
    assert.throws(() => as("manager", "base.editCustomer", late), refusal("conflict"));
  });
});

describe("the registry", () => {
  test("puts modules in menu order and finds mistakes early", () => {
    assert.deepEqual(checkModules({ notes: notesModule }), [notesModule]);
    assert.throws(() => checkModules({ other: notesModule }), /must live in/);
  });
});
