import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Row } from "../src/core/storage.ts";
import { storages } from "./support.ts";

const TABLE = "base_customers";

function customer(id: string, name = id): Row {
  const stamps = { version: 1, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
  return { id, name, contact: "", email: "", phone: "", address: "", notes: "", ...stamps };
}

for (const [kind, open] of Object.entries(storages)) {
  describe(`${kind} storage`, () => {
    test("keeps rows in the order they were added, also after a change", () => {
      const storage = open();
      for (const id of ["b", "a", "c"]) storage.add("one", TABLE, customer(id));
      storage.replace("one", TABLE, customer("b", "changed"));
      assert.deepEqual(
        storage.list("one", TABLE).map(({ name }) => name),
        ["changed", "a", "c"],
      );
    });

    test("finds rows by field values", () => {
      const storage = open();
      storage.add("one", TABLE, customer("a", "same"));
      storage.add("one", TABLE, customer("b", "same"));
      storage.add("one", TABLE, customer("c", "other"));
      assert.equal(storage.list("one", TABLE, { name: "same" }).length, 2);
      assert.equal(storage.find("one", TABLE, "c")?.name, "other");
      assert.equal(storage.find("one", TABLE, "missing"), undefined);
    });

    test("keeps companies apart, even with equal ids", () => {
      const storage = open();
      storage.add("one", TABLE, customer("a", "mine"));
      storage.add("two", TABLE, customer("a", "theirs"));
      storage.remove("two", TABLE, "a");
      assert.equal(storage.find("one", TABLE, "a")?.name, "mine");
      assert.deepEqual(storage.list("two", TABLE), []);
    });

    test("undoes everything when a transaction fails", () => {
      const storage = open();
      storage.add("one", TABLE, customer("a"));
      storage.add("one", TABLE, customer("b"));
      const before = storage.list("one", TABLE);
      assert.throws(() =>
        storage.transaction(() => {
          storage.remove("one", TABLE, "a");
          storage.replace("one", TABLE, customer("b", "changed"));
          storage.add("one", TABLE, customer("c"));
          throw new Error("stop");
        }),
      );
      assert.deepEqual(storage.list("one", TABLE), before);
    });

    test("refuses a second row with the same id and a change to a missing row", () => {
      const storage = open();
      storage.add("one", TABLE, customer("a"));
      assert.throws(() => storage.add("one", TABLE, customer("a")));
      assert.throws(() => storage.replace("one", TABLE, customer("b")));
    });

    test("returns flags, lists and empty values as they went in", () => {
      const storage = open();
      const stamps = { id: "x", version: 1, createdAt: "", updatedAt: "" };
      const row = { ...stamps, on: true, settings: { limit: 5, names: ["a", "it's"] } };
      storage.add("one", "base_modules", row);
      assert.deepEqual(storage.list("one", "base_modules", { on: true }), [row]);
      assert.deepEqual(storage.list("one", "base_modules", { on: false }), []);
    });

    test("does not share memory with the caller", () => {
      const storage = open();
      storage.add("one", TABLE, customer("a", "before"));
      const row = storage.find("one", TABLE, "a");
      if (row) row.name = "after";
      assert.equal(storage.find("one", TABLE, "a")?.name, "before");
    });
  });
}

test("both storages end up equal after the same random changes", () => {
  let seed = 7;
  const random = (below: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * below);
  };
  const both = Object.values(storages).map((open) => open());
  for (let turn = 0; turn < 600; turn += 1) {
    const id = `row-${random(25)}`;
    const name = `name-${random(5)}`;
    const kind = random(4);
    const fails = random(4) === 0;
    const outcomes = both.map((storage) => {
      try {
        storage.transaction(() => {
          if (kind === 0) storage.remove("one", TABLE, id);
          else if (kind === 1) storage.replace("one", TABLE, customer(id, name));
          else storage.add("one", TABLE, customer(id, name));
          if (fails) throw new Error("undo this one");
        });
        return "kept";
      } catch {
        return "undone";
      }
    });
    assert.equal(outcomes[0], outcomes[1]);
  }
  const [memory, sqlite] = both.map((storage) => storage.list("one", TABLE));
  assert.ok((memory?.length ?? 0) > 5);
  assert.deepEqual(memory, sqlite);
});
