/* Rules that hold for every module. A new module is covered here without a change. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Role } from "../src/core/roles.ts";
import { createMemoryStorage } from "../src/core/storage.ts";
import { attempt, exampleInput, idsIn, namesRecord, operations } from "./operations.ts";
import { moduleIds, sampleAt, testCompany } from "./support.ts";

const NOW = new Date("2026-03-11T15:00:00Z");
const PEOPLE: Record<Role, string> = { owner: "rosa", manager: "dana", field: "theo" };
const who = (personId: string) => ({ companyId: "sample", personId });

test("every query and action turns away the roles that lack the permission", () => {
  const { engine } = sampleAt(NOW);
  for (const { moduleId, name, permission, seePermission, input } of operations) {
    for (const [role, personId] of Object.entries(PEOPLE)) {
      const allowed = permission.roles.includes(role) && seePermission.roles.includes(role);
      if (allowed) continue;
      const outcome = attempt(() =>
        engine.run(who(personId), moduleId, name, exampleInput(input, "none")),
      );
      const kind = "refusal" in outcome ? outcome.refusal.kind : "allowed";
      assert.equal(kind, "forbidden", `${moduleId}.${name} as ${role}`);
    }
  }
});

test("field workers never receive amounts, except ones they entered themselves", () => {
  const { engine, storage } = sampleAt(NOW);
  const ids = idsIn(storage.dump());
  const findMoney = (value: unknown): boolean => {
    if (typeof value !== "object" || value === null) return false;
    return Object.entries(value).some(
      ([key, part]) =>
        key.endsWith("Cents") || (key === "kind" && part === "money") || findMoney(part),
    );
  };
  for (const { moduleId, name, isAction, input, ownMoney } of operations) {
    if (isAction || ownMoney) continue;
    for (const id of namesRecord(input) ? ids : ["none"]) {
      const outcome = attempt(() =>
        engine.run(who("theo"), moduleId, name, exampleInput(input, id)),
      );
      if (!("result" in outcome)) continue;
      assert.equal(findMoney(outcome.result), false, `${moduleId}.${name} shows money to Theo`);
    }
  }
});

test("nobody reaches another company, whichever ids they send", () => {
  const storage = createMemoryStorage();
  const { engine } = sampleAt(NOW, storage);
  const stranger = testCompany({ storage, companyId: "other" }).owner;
  const theirs = () =>
    JSON.stringify(Object.entries(storage.dump()).filter(([key]) => key.startsWith("sample/")));
  const before = theirs();
  const ids = idsIn(storage.dump()).filter((id) => before.includes(`"${id}"`));

  for (const { moduleId, name, input } of operations) {
    if (!namesRecord(input)) continue;
    for (const id of ids.filter(
      (candidate) => !moduleIds.includes(candidate) && candidate !== "company",
    )) {
      const outcome = attempt(() =>
        engine.run(stranger, moduleId, name, exampleInput(input, id), undefined, undefined, "USD"),
      );
      if (!("result" in outcome)) continue;
      const shown = JSON.stringify(outcome.result ?? null);
      assert.ok(!shown.includes("Marlpit") && shown.length < 400, `${moduleId}.${name}: ${shown}`);
    }
  }
  assert.equal(theirs(), before);
});

test("every mix of modules works, and a module that is off is gone", () => {
  const { engine, storage, owner } = sampleAt(NOW);
  const dump = storage.dump();
  // Eight modules make 256 mixes, so every query tries a few records and not all of them.
  const queries = operations
    .filter(({ isAction }) => !isAction)
    .map((query) => {
      const ids = namesRecord(query.input) ? idsIn(dump, `${query.moduleId}_`, 2) : ["none"];
      return { ...query, inputs: ids.map((id) => exampleInput(query.input, id)) };
    });

  for (let mix = 0; mix < 2 ** moduleIds.length; mix += 1) {
    const isOn = (id: string) => id === "base" || Boolean(mix & (1 << moduleIds.indexOf(id)));
    for (const id of moduleIds) engine.run(owner, "base", "setModule", { id, on: isOn(id) });
    const label = moduleIds.filter(isOn).join(", ") || "nothing on";

    for (const { moduleId, name, input, inputs } of queries) {
      const personId = moduleId === "base" && mix % 2 === 1 ? "theo" : "rosa";
      const run = (values: object) => engine.run(who(personId), moduleId, name, values);
      if (!isOn(moduleId)) {
        const outcome = attempt(() => run(inputs[0] ?? {}));
        const isGone = "refusal" in outcome && outcome.refusal.kind === "missing";
        assert.ok(isGone, `${label}: ${name}`);
        continue;
      }
      for (const values of inputs) {
        const outcome = attempt(() => run(values));
        if (namesRecord(input)) continue;
        const isRefused = "refusal" in outcome && outcome.refusal.kind !== "forbidden";
        assert.ok(!isRefused, `${label}: ${moduleId}.${name}`);
      }
    }
  }
});
