/* What is being typed in a form, and how it becomes the input of an action. */
import type { Field, FieldKind, Shape } from "../../core/fields.ts";
import { parseHundredths } from "../../core/money.ts";
import { keyOf, type LineDraft, mergeLines, withKey } from "./merge-lines.ts";

/** Values by field name. Numbers are kept as the text that was typed. */
export type Draft = Record<string, unknown>;

const HUNDREDTHS: readonly FieldKind[] = ["money", "quantity", "percent"];

function toTyped(field: Field, value: unknown): unknown {
  if (field.kind === "list") {
    return (value as Draft[]).map((item) => withKey(toDraft(field.item ?? {}, item)));
  }
  if (typeof value !== "number") return value ?? "";
  if (field.kind === "money") return (value / 100).toFixed(2);
  return String(HUNDREDTHS.includes(field.kind) ? value / 100 : value);
}

function fromTyped(field: Field, typed: unknown): unknown {
  if (field.kind === "list") {
    return (typed as Draft[]).map((item) => toInput(field.item ?? {}, item));
  }
  if (typeof typed !== "string") return typed;
  if (typed.trim() === "") return field.optional && field.initial === null ? null : "";
  // What is not a number stays text, and the field check then asks for a number.
  if (HUNDREDTHS.includes(field.kind)) return parseHundredths(typed) ?? typed;
  if (field.kind === "whole") return /^\d+$/.test(typed.trim()) ? Number(typed) : typed;
  return typed;
}

/** One step up or down from what is typed, to the next full step. Stays within the limits. */
export function nextStep(field: Field, typed: unknown, direction: 1 | -1): unknown {
  const { step = 1, min = 0, max = Number.MAX_SAFE_INTEGER } = field;
  const from = fromTyped(field, typed);
  const steps = typeof from === "number" ? from / step : 0;
  const next = direction === 1 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1;
  const lowest = Math.ceil(min / step);
  const highest = Math.floor(max / step);
  return toTyped(field, Math.min(highest, Math.max(lowest, next)) * step);
}

export function toDraft(shape: Shape, start: object): Draft {
  const values: Readonly<Record<string, unknown>> = { ...start };
  const entries = Object.entries(shape).map(([name, field]) => [
    name,
    toTyped(field, values[name] ?? field.initial),
  ]);
  return Object.fromEntries(entries);
}

/** The same for a form that is already open. Lines in the same place stay the same lines. */
export function toNextDraft(shape: Shape, start: object, before: Draft): Draft {
  const next = toDraft(shape, start);
  for (const [name, { kind }] of Object.entries(shape)) {
    if (kind !== "list") continue;
    const lines = before[name] as LineDraft[];
    next[name] = (next[name] as LineDraft[]).map((line, index) =>
      withKey(line, lines[index] && keyOf(lines[index])),
    );
  }
  return next;
}

interface Merged {
  draft: Draft;
  /** What the draft is based on now, to compare with the next time. */
  from: Draft;
  /** What is saved now in the fields that both people changed, as it is stored. */
  savedNow: Record<string, unknown>;
  /** Lists that could not be brought together, so that saving replaces what is saved now. */
  replaces: readonly string[];
}

/**
 * Brings a draft up to date with a record that someone else changed. What was typed stays. The
 * other fields take what is saved now, and so does every line and column nobody typed on.
 */
export function mergeDraft(
  shape: Shape,
  from: Draft,
  typed: Draft,
  start: object,
  savedBefore = false,
): Merged {
  const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const latest = toDraft(shape, start);
  const stored = toInput(shape, latest);
  const draft: Draft = {};
  const base = { ...latest };
  const savedNow: Record<string, unknown> = {};
  const replaces: string[] = [];
  for (const [name, field] of Object.entries(shape)) {
    const isTyped = !isSame(typed[name], from[name]);
    draft[name] = isTyped ? typed[name] : latest[name];
    const isBoth = isTyped && (savedBefore || !isSame(latest[name], from[name]));
    if (!isBoth) continue;
    if (field.kind === "list") {
      const item = field.item ?? {};
      const merged = mergeLines({
        shape: item,
        isSame: (column, a, b) => isSame(fromTyped(column, a), fromTyped(column, b)),
        empty: toDraft(item, {}),
        from: from[name] as LineDraft[],
        typed: typed[name] as LineDraft[],
        latest: latest[name] as LineDraft[],
      });
      if (merged) {
        draft[name] = merged.lines;
        base[name] = merged.base;
      } else replaces.push(name);
    }
    if (!isSame(stored[name], fromTyped(field, draft[name]))) savedNow[name] = stored[name];
  }
  return { draft, from: base, savedNow, replaces };
}

export function toInput(shape: Shape, draft: Draft): Record<string, unknown> {
  const entries = Object.entries(shape).map(([name, field]) => [
    name,
    fromTyped(field, draft[name]),
  ]);
  return Object.fromEntries(entries);
}
