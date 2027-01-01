/* The tab owns unanswered saves. A form is only a place to show the answer. */
import { useSyncExternalStore } from "react";
import type { Answer } from "../core/engine.ts";
import { formatHundredths, formatMoney } from "../core/money.ts";
import { randomId } from "../core/random.ts";
import { Refusal } from "../core/refusal.ts";
import type { Client } from "./client.ts";

export interface Writing {
  name: string;
  typed: unknown;
  detail?: string;
  entry?: boolean;
}
interface Request {
  person: string;
  moduleId: string;
  name: string;
  input: unknown;
  currency?: string;
  form?: Writing;
  page: string;
}
export interface Save extends Request {
  key: string;
  label: string;
  separate?: boolean;
  waiting?: Promise<Answer>;

  answer?: Answer;
  reason?: string;
  reader?: object;
  shown?: boolean;
}

const saves = new Set<Save>();
const listeners = new Set<() => void>();
let revision = 0;
function subscribe(listen: () => void) {
  listeners.add(listen);
  return () => {
    listeners.delete(listen);
  };
}
export function changed() {
  revision++;
  for (const listen of listeners) listen();
}
export function useSaves(person: string) {
  useSyncExternalStore(subscribe, () => revision);
  return [...saves].filter((s) => s.person === person);
}
export function hasSaves() {
  return saves.size > 0;
}
export function forgetSaves() {
  saves.clear();
  changed();
}
export function dismiss(save: Save) {
  if (!save.answer) return;
  saves.delete(save);
  changed();
}
export function forForm(person: string, name: string) {
  return [...saves].find((s) => s.person === person && !s.separate && s.form?.name === name);
}

function labelOf({ input, form, currency }: Request, done: string) {
  const r = input as Record<string, unknown>;
  const fields = (r.values ?? r) as Record<string, unknown>;
  const details = Object.entries(fields).flatMap(([key, value]) => {
    if (key.endsWith("Cents") && typeof value === "number" && currency)
      return [formatMoney(value, currency)];
    if (key.endsWith("Days")) return [`${value} days`];
    if (key === "lines" && Array.isArray(value) && currency)
      return value.map(
        (line) =>
          `${line.description}: ${formatHundredths(line.quantity)} at ${formatMoney(line.unitCents, currency)}`,
      );
    if (key === "quantity" || key === "counted") return [formatHundredths(Number(value))];
    if (key === "hours") return [`${formatHundredths(Number(value))} hours`];
    if (["title", "name", "day", "reason", "start", "end", "note", "answer"].includes(key) && value)
      return [String(value)];
    return [];
  });
  return [done, form?.detail || details.join(", ")].filter(Boolean).join(": ");
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A changed value is never sent to find out about an earlier save. */
export function start(request: Request, done: string) {
  const { person, moduleId, name, input, form } = request;
  const previous = [...saves].find(
    (s) =>
      !s.separate &&
      s.person === person &&
      s.moduleId === moduleId &&
      s.name === name &&
      ((form && s.form?.name === form.name) ||
        same(s.input, input) ||
        (!form &&
          !s.form &&
          s.page === request.page &&
          (s.input as { id?: string }).id === (input as { id?: string }).id)),
  );
  if (previous) return { save: previous, retry: true, corrected: !same(previous.input, input) };
  const save: Save = {
    ...request,
    key: randomId(),
    label: labelOf(request, done),
  };
  saves.add(save);
  changed();
  return { save, retry: false, corrected: false };
}

/** One flight at a time, even if the page that started it no longer exists. Only an
 * explicit unchanged retry can send the original again. Checks carry no form data. */
export function send(
  client: Client,
  save: Save,
  mode: "first" | "retry" | "check",
  left: () => boolean,
): Promise<Answer> {
  if (save.answer) return Promise.resolve(save.answer);
  if (save.waiting) return save.waiting;
  const { moduleId, name, input, key, person, currency } = save;
  const check = async () => {
    const answer = (await client.run(
      "receipt",
      "check",
      { moduleId, name },
      key,
      person,
    )) as Answer;
    if (typeof answer?.saved !== "boolean") throw new Error("No answer");
    return answer;
  };
  async function ask() {
    if (mode === "check") return check();
    let result: unknown;
    const since = performance.now();
    try {
      result = await client.run(moduleId, name, input, key, person, currency);
    } catch (error) {
      if (error instanceof Refusal) {
        if (mode === "first") {
          save.answer = { saved: false };
          throw error;
        }
        // A refusal of a retry may have happened before the number was even read.
        const answer = await check();
        if (answer.saved) return answer;
        save.answer = answer;
        throw error;
      }
      if (left() || save.separate) return check();
      throw error;
    }
    if (mode === "retry" || left() || save.separate || performance.now() - since > 2000)
      return check();
    return { saved: true, result };
  }
  save.waiting = ask()
    .then((answer) => {
      save.answer = answer;
      return answer;
    })
    .finally(() => {
      save.waiting = undefined;
    });
  changed();
  return save.waiting;
}

export function report(save: Save, answer?: Answer, reason?: string) {
  if (answer) save.answer = answer;
  save.reason = reason;
  // The oldest request can have the newest answer. Never put back a signed-out save.
  if (saves.delete(save)) saves.add(save);
  changed();
}
