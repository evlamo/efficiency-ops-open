/* Exercise every action at the same boundary used by the forms and the plain buttons.
 * Only the delivery of requests and answers is controlled here. The work and receipts are real. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refusal } from "../src/core/refusal.ts";
import { type Client, Unreachable } from "../src/web/client.ts";
import { dismiss, forForm, forgetSaves, send, start } from "../src/web/saves.ts";
import { operations } from "./operations.ts";
import { example } from "./save-examples.ts";

const here = () => false;
const left = () => true;
for (const { moduleId, name, isAction } of operations) {
  if (!isAction) continue;
  const action = `${moduleId}.${name}`;
  test(`${action}: one answer after lost, dropped, late and refused saves`, async () => {
    for (const scenario of ["lost", "late", "dropped", "refused", "correction"]) {
      forgetSaves();
      const { engine, storage, who, input } = example(action);
      const person = who.personId;
      const form = { name: action, typed: input };
      const request = {
        moduleId,
        name,
        input,
        currency: "USD",
        person,
        form,
        page: `#/${moduleId}`,
      };
      const { save } = start(request, action);
      const gate = Promise.withResolvers<void>();
      let signedOut = false;
      let tries = 0;
      const client: Client = {
        onOutsideChange: () => () => {},
        async run(m, n, data, key, shown, currency) {
          assert.equal(shown, person);
          assert.equal(key, save.key);
          if (signedOut) throw new Refusal("signedOut", "Sign in");
          if (m !== "receipt") {
            assert.deepEqual(data, input);
            assert.equal(currency, "USD");
            if (++tries === 1) {
              if (scenario === "late" || scenario === "refused") await gate.promise;
              if (scenario === "refused") throw new Refusal("invalid", "Refused");
              if (scenario === "dropped") throw new Unreachable();
            }
          }
          const result = engine.run(who, m, n, data, key, shown, currency);
          if (m !== "receipt" && tries === 1 && scenario !== "late") throw new Unreachable();
          return result;
        },
      };
      const history = () => storage.list(who.companyId, "base_history").length;
      const before = history();
      const first = send(
        client,
        save,
        "first",
        scenario === "late" || scenario === "refused" ? left : here,
      );
      const rebuild = () => start(structuredClone(request), action);
      assert.equal(rebuild().save, save);
      assert.equal(forForm("other", action), undefined);
      if (scenario === "late" || scenario === "refused") {
        assert.equal(send(client, rebuild().save, "retry", here), first);
        save.separate = true; // Clear while away. The old answer must survive the fresh form.
        const next = rebuild().save;
        assert.notEqual(next.key, save.key);
        gate.resolve();
        if (scenario === "refused") await assert.rejects(first, /Refused/);
        else await first;
        assert.equal(forForm(person, action), next);
        assert.equal(tries, 1);
      } else {
        await assert.rejects(first, Unreachable);
        dismiss(save);
        assert.equal(forForm(person, action), save);
        signedOut = true;
        await assert.rejects(send(client, rebuild().save, "retry", here), /Sign in/);
        signedOut = false;
        assert.equal(save.answer, undefined);
        if (moduleId !== "base" && scenario === "lost") {
          const toggle = (on: boolean) =>
            engine.run({ ...who, personId: "rosa" }, "base", "setModule", { id: moduleId, on });
          toggle(false);
          await assert.rejects(send(client, save, "retry", here), /turned off/);
          toggle(true);
          assert.equal(save.answer, undefined);
        }
        const committed = structuredClone(storage.dump());
        const changed = start({ ...request, input: { ...input, correction: true } }, action);
        assert.ok(changed.corrected);
        assert.equal(changed.save, save);
        await send(client, rebuild().save, scenario === "lost" ? "retry" : "check", here);
        if (scenario !== "dropped") assert.deepEqual(storage.dump(), committed);
        else
          assert.throws(
            () => engine.run(who, moduleId, name, input, save.key, person, "USD"),
            /already sent once/,
          );
      }
      const saved = scenario !== "refused" && scenario !== "dropped";
      assert.equal(save.answer?.saved, saved, scenario);
      assert.equal(history() > before, saved, scenario);
      assert.ok(save.label);
      assert.deepEqual(save.form?.typed, input);
      dismiss(save);
      const next = rebuild().save;
      assert.notEqual(next.key, save.key);
      if (!saved) {
        assert.equal(
          (
            await send(
              { ...client, run: async (...args) => engine.run(who, ...args) },
              next,
              "first",
              here,
            )
          ).saved,
          true,
        );
        assert.ok(history() > before);
      }
    }
  });
}
