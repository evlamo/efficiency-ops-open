/* The real form, its save hook and the demo engine. Only the delivery time changes. */
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { createEngine, type Who } from "../../src/core/engine.ts";
import type { Shape } from "../../src/core/fields.ts";
import { Refusal } from "../../src/core/refusal.ts";
import { createMemoryStorage, type MemoryDump } from "../../src/core/storage.ts";
import { type App, AppContext } from "../../src/web/app-context.ts";
import { type Client, Unreachable } from "../../src/web/client.ts";
import { DataProvider, useActing, useData } from "../../src/web/data.tsx";
import { demoModules } from "../../src/web/demo/modules.ts";
import { forgetTyped, sessionOf } from "../../src/web/kept.ts";
import { SaveNews } from "../../src/web/kit/feedback.tsx";
import { Form } from "../../src/web/kit/form.tsx";

interface Example {
  moduleId: string;
  name: string;
  who: Who;
  input: object;
  data: MemoryDump;
}
function Screen({
  moduleId,
  name,
  who,
  input,
  shape,
  also,
  corrected,
}: Omit<Example, "data"> & { shape: Shape; also: Record<string, unknown>; corrected: boolean }) {
  useData().shownTo.current = who.personId;
  const save = useActing<object, unknown>(moduleId, name, "Done");
  return (
    <>
      <h1>{`${moduleId}.${name}`}</h1>
      <Form
        shape={shape}
        start={input}
        also={also}
        action={{
          ...save,
          run: (v: object, ...args) =>
            save.run(corrected ? { ...v, correction: true } : v, ...args),
        }}
        submit="Save"
        onDone={() => {}}
      />
    </>
  );
}
const root = createRoot(document.body);
export async function walk({ moduleId, name, who, input, data }: Example) {
  const action = `${moduleId}.${name}`;
  const op = demoModules.find((m) => m.schema.id === moduleId)?.actions[name];
  if (!op) throw Error(action);
  // Links and picked rows are supplied by the page, not typed in a text box.
  const shape = Object.fromEntries(
    Object.entries(op.input as Shape).filter(
      ([key, f]) =>
        key in input &&
        key !== "version" &&
        (key === "lines" || !["ref", "list", "data", "id"].includes(f.kind)),
    ),
  );
  const also = Object.fromEntries(Object.entries(input).filter(([key]) => !(key in shape)));
  const counts: Record<string, number> = {};
  for (const mode of [
    "retry",
    "correct",
    "clear",
    "late",
    "dropped",
    "refused",
    "wait",
    "revise",
    "missing",
  ]) {
    forgetTyped();
    sessionOf(who.personId);
    const storage = createMemoryStorage(structuredClone(data));
    const engine = createEngine({
      modules: demoModules,
      storage,
      clock: () => new Date("2026-03-10T14:00Z"),
    });
    const facts = engine.run(who, "base", "start", {}) as App;
    const history = () => storage.list(who.companyId, "base_history").length;
    const before = history();
    const gate = Promise.withResolvers<void>();
    const lost = ["retry", "correct", "clear", "missing"].includes(mode);
    let switchLines = 0;
    let signedOut = false,
      tries = 0,
      corrected = false;
    const client: Client = {
      onOutsideChange: () => () => {},
      async run(m, n, v, key, person, currency) {
        if (signedOut) throw new Refusal("signedOut", "Sign in");
        if (m === "receipt") return engine.run(who, m, n, v, key, person, currency);
        if (++tries === 1 && !lost) await gate.promise;
        if (mode === "refused") throw new Refusal("invalid", "Rejected");
        if (mode === "dropped" || (mode === "missing" && tries === 1)) throw new Unreachable();
        const answer = engine.run(who, m, n, v, key, person, currency);
        if (tries === 1 && lost) throw new Unreachable();
        return answer;
      },
    };
    const show = (key: number) =>
      flushSync(() =>
        root.render(
          <DataProvider client={client}>
            <AppContext value={facts}>
              <SaveNews reopen={() => {}} />
              {key > 0 && (
                <main>
                  <Screen key={key} {...{ moduleId, name, who, input, shape, also, corrected }} />
                </main>
              )}
            </AppContext>
          </DataProvider>,
        ),
      );
    // biome-ignore lint/performance/useDomNodeTextContent: a hidden answer does not count
    const text = () => document.body.innerText;
    const wait = async (words: string) => {
      for (let i = 0; i < 80; i++) {
        if (text().includes(words)) return;
        await new Promise((r) => setTimeout(r, 2));
      }
      throw Error(`${action} ${mode}: expected ${words}, got ${text()}`);
    };
    const submit = () => document.querySelector("form")?.requestSubmit();
    show(1);
    submit();
    if (lost) await wait("Cannot reach");
    show(0);
    show(2);
    await wait("may be saved already");
    if (mode === "wait" || mode === "revise") {
      corrected = mode === "revise";
      show(3);
      submit();
      gate.resolve();
      await wait(corrected ? "first try was saved" : `Saved: ${action}`);
      if (tries !== 1) throw Error(`${action}: sent again before the first answer`);
    } else if (lost && mode !== "clear") {
      signedOut = true;
      submit();
      await wait("session ended");
      signedOut = false;
      if (moduleId !== "base") {
        const toggle = (on: boolean) =>
          engine.run({ ...who, personId: "rosa" }, "base", "setModule", { id: moduleId, on });
        const prior = history();
        toggle(false);
        submit();
        await wait("turned off");
        toggle(true);
        switchLines = history() - prior;
      }
      corrected = mode !== "retry";
      show(3);
      submit();
      await wait(
        mode === "missing"
          ? `Not saved: ${action}`
          : corrected
            ? "first try was saved"
            : `Saved: ${action}`,
      );
    } else {
      const clear = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent === "Clear what I typed",
      );
      if (!clear) throw Error(`No Clear for ${action}`);
      clear.click();
      show(0);
      gate.resolve();
      const saved = mode === "late" || mode === "clear";
      await wait(`${saved ? "Saved" : "Not saved"}: ${action}`);
      if (!saved) await wait("Get my entry back");
    }
    counts[mode] = history() - before - switchLines;
    flushSync(() => root.render(null));
  }
  return counts;
}
window.walk = walk;
