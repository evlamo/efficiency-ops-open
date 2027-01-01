import assert from "node:assert/strict";
import { test } from "node:test";
import type { Answer } from "../src/core/engine.ts";
import { exampleInput, operations } from "./operations.ts";
import { storages, testCompany } from "./support.ts";

for (const [store, open] of Object.entries(storages)) {
  test(`${store}: checking a missing number stops even a save still on its way`, () => {
    const { engine, owner, storage } = testCompany({ storage: open() });
    const before = storage.list("acme", "base_history");
    for (const { moduleId, name, input, isAction } of operations) {
      if (!isAction) continue;
      const key = `pending-${moduleId}-${name}`;
      const check = () =>
        engine.run(owner, "receipt", "check", { moduleId, name }, key, owner.personId);
      assert.deepEqual(check(), { saved: false });
      assert.throws(
        () =>
          engine.run(
            owner,
            moduleId,
            name,
            exampleInput(input, "example"),
            key,
            owner.personId,
            "USD",
          ),
        /already sent once/,
        key,
      );
      assert.deepEqual(check(), { saved: false });
    }
    assert.deepEqual(storage.list("acme", "base_history"), before);
  });
  test(`${store}: an answer belongs to one person and action and reports later changes`, () => {
    const { engine, owner, as } = testCompany({ storage: open() });
    const key = "lost-customer-answer";
    const check = (name = "addCustomer", person = owner.personId) =>
      engine.run(owner, "receipt", "check", { moduleId: "base", name }, key, person) as Answer;
    const added: { id: string } = as("owner", "base.addCustomer", { name: "Elm" }, key);
    assert.throws(() => check("addJob"), /different save/);
    assert.throws(() => check("addCustomer", "elsewhere"), /signed in now/);
    assert.deepEqual(check(), {
      saved: true,
      result: added,
      ref: `customers/${added.id}`,
      changed: false,
    });
    as("owner", "base.editCustomer", { ...added, version: 1, name: "Fir" });
    assert.equal(check().changed, true);
  });
}
