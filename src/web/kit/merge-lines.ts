/* Brings a list of lines up to date with a list that someone else saved meanwhile. */
import type { Field, Shape } from "../../core/fields.ts";
import type { Draft } from "./draft.ts";

/** Tells the lines of one form apart while they are typed on. Never sent. */
const KEY = Symbol("line");
let lastKey = 0;

export type LineDraft = Draft & { [KEY]?: number };

/** The line with the key of another one, or with a new one. */
export function withKey(line: LineDraft, key?: number): LineDraft {
  if (key === undefined) lastKey += 1;
  return { ...line, [KEY]: key ?? lastKey };
}

export const keyOf = (line: LineDraft): number | undefined => line[KEY];

type IsSame = (field: Field, a: unknown, b: unknown) => boolean;

const isText = ({ kind }: Field) => kind === "text" || kind === "longText";

/** How sure it is that two lines are the same line, a little changed. 0 is another line. */
function likeness(shape: Shape, isSame: IsSame, a: LineDraft, b: LineDraft): number {
  const columns = Object.entries(shape);
  const same = (test: (field: Field) => boolean) =>
    columns
      .filter(([, field]) => test(field))
      .map(([name, field]) => isSame(field, a[name], b[name]));
  const ids = same(({ kind }) => kind === "id");
  if (ids.includes(false)) return 0;
  const texts = same(isText);
  const others = same((field) => field.kind !== "id" && !isText(field));
  const hasSameText = !texts.includes(false);
  const count = others.filter(Boolean).length;
  if (hasSameText) return 10 + count;
  return count === others.length ? count : 0;
}

type Pair = readonly [number, number];

/** The pairs that are most alike together. Lines never change places, so pairs never cross. */
function bestPairs(rows: number, columns: number, score: (a: number, b: number) => number): Pair[] {
  const best = Array.from({ length: rows + 1 }, () => new Array<number>(columns + 1).fill(0));
  const at = (a: number, b: number) => best[a]?.[b] ?? 0;
  for (let a = rows - 1; a >= 0; a -= 1) {
    for (let b = columns - 1; b >= 0; b -= 1) {
      const paired = score(a, b);
      const both = paired > 0 ? paired + at(a + 1, b + 1) : 0;
      (best[a] as number[])[b] = Math.max(both, at(a + 1, b), at(a, b + 1));
    }
  }
  const pairs: Pair[] = [];
  let [a, b] = [0, 0];
  while (a < rows && b < columns) {
    const paired = score(a, b);
    if (paired > 0 && at(a, b) === paired + at(a + 1, b + 1)) {
      pairs.push([a, b]);
      a += 1;
      b += 1;
    } else if (at(a, b) === at(a + 1, b)) a += 1;
    else b += 1;
  }
  return pairs;
}

interface MergeLines {
  shape: Shape;
  isSame: IsSame;
  /** A line nobody wrote in, such as the one an empty form starts with. */
  empty: LineDraft;
  /** What the form started from. */
  from: readonly LineDraft[];
  typed: readonly LineDraft[];
  latest: readonly LineDraft[];
}

/**
 * Lines and columns nobody typed on are as they are saved now. Null when it is not clear which of
 * the saved lines a typed one belongs to. A guess could put the price of one thing on another.
 */
export function mergeLines({ shape, isSame, empty, ...lists }: MergeLines) {
  const names = Object.keys(shape);
  const isSameLine = (a: LineDraft, b: LineDraft) =>
    names.every((name) => isSame(shape[name] as Field, a[name], b[name]));
  const isWritten = (line: LineDraft) => !isSameLine(line, empty);
  const from = lists.from.filter(isWritten);
  const latest = lists.latest.filter(isWritten);
  const typed = lists.typed;
  const typedFor = (line: LineDraft) => typed.find((one) => keyOf(one) === keyOf(line));
  const isTouched = (line: LineDraft) => {
    const mine = typedFor(line);
    return !mine || !isSameLine(mine, line);
  };

  const pairs = bestPairs(from.length, latest.length, (a, b) =>
    likeness(shape, isSame, from[a] as LineDraft, latest[b] as LineDraft),
  );
  /** Where each line of "from" is in what is saved now. */
  const savedAt = new Map(pairs);
  const places = new Set(savedAt.values());
  let [nextFrom, nextLatest] = [0, 0];
  for (const [a, b] of [...pairs, [from.length, latest.length] as const]) {
    // Lines went and others came in the same place. They may be the same ones, rewritten.
    if (b > nextLatest && from.slice(nextFrom, a).some(isTouched)) return null;
    [nextFrom, nextLatest] = [a + 1, b + 1];
  }

  /** What is saved now, with the keys of the lines on screen, to compare with the next time. */
  const base = [...latest];
  const merged = new Map<number, LineDraft>();
  const removed = new Set<number>();
  for (const [index, at] of savedAt) {
    const line = from[index] as LineDraft;
    const saved = latest[at] as LineDraft;
    const mine = typedFor(line);
    if (!mine) {
      removed.add(at);
      continue;
    }
    const columns = names.map((name) => {
      const isTyped = !isSame(shape[name] as Field, mine[name], line[name]);
      return [name, isTyped ? mine[name] : saved[name]];
    });
    const key = { [KEY]: keyOf(mine) };
    merged.set(at, { ...Object.fromEntries(columns), ...key });
    base[at] = { ...saved, ...key };
  }

  // What is only here stays under the line it stands under.
  const under = new Map<number, LineDraft[]>();
  let last = -1;
  for (const mine of typed) {
    const index = from.findIndex((line) => keyOf(line) === keyOf(mine));
    const at = savedAt.get(index);
    if (at !== undefined) {
      last = at;
      continue;
    }
    const wasRemoved = index >= 0 && !isTouched(from[index] as LineDraft);
    const isThere = latest.some((line, place) => !places.has(place) && isSameLine(line, mine));
    if (wasRemoved || isThere || !isWritten(mine)) continue;
    under.set(last, [...(under.get(last) ?? []), mine]);
  }
  // New lines at the end stay at the end, below the ones that someone else added there.
  const lines = last === -1 ? [] : [...(under.get(-1) ?? [])];
  latest.forEach((line, at) => {
    if (!removed.has(at)) lines.push(merged.get(at) ?? line);
    if (at !== last) lines.push(...(under.get(at) ?? []));
  });
  lines.push(...(under.get(last) ?? []));
  return { lines, base };
}
