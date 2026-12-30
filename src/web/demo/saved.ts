/* Keeps the demo company in this browser between visits. */
import type { AnyModule } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";
import type { Shape } from "../../core/fields.ts";
import type { MemoryDump } from "../../core/storage.ts";

export const SAVED_KEY = "demo-company";

export interface SavedDemo {
  /** Which tables and fields the data was made for. */
  shape: string;
  builtOn: Day;
  /** False while the visitor has only looked around. */
  changed: boolean;
  personId: string;
  data: MemoryDump;
  /** Names of the last saves in it, the newest last. A save that is not in it was written over. */
  saves?: readonly string[];
}

/** The same text for the same tables, and another one as soon as any field differs. */
export function shapeOf(modules: readonly AnyModule[]): string {
  const describe = (shape: Shape): string =>
    Object.entries(shape)
      .map(
        ([name, field]) => `${name}:${field.kind}${field.item ? `(${describe(field.item)})` : ""}`,
      )
      .join();
  return modules
    .flatMap(({ schema }) =>
      Object.entries(schema.tables as Record<string, Shape>).map(
        ([name, shape]) => `${schema.id}_${name}(${describe(shape)})`,
      ),
    )
    .join();
}

function read(): SavedDemo | null {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function readSaved(shape: string): SavedDemo | null {
  const saved = read();
  return saved?.shape === shape ? saved : null;
}

/** Whether the visitor changed something here with a build that had other tables. */
export function hasOldChanges(shape: string): boolean {
  const saved = read();
  return Boolean(saved?.changed) && saved?.shape !== shape;
}

/** False when the browser refuses, such as in a private window or when it is full. */
export function writeSaved(saved: SavedDemo): boolean {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

/** Two tabs that save together in a browser without locks have both written by then. */
const SETTLED_MS = 100;

/**
 * One tab at a time, so that nothing is written between reading what is saved and writing it back.
 * A browser without locks, such as an old one or a page without https, gets no turn to wait for.
 * There "check" runs a little later, to find out whether another tab wrote over it.
 */
export async function inTurn<T>(work: () => T, check: () => void): Promise<T> {
  // The types say it is always there.
  const locks: LockManager | undefined = navigator.locks;
  if (locks) return locks.request(SAVED_KEY, () => work());
  const result = work();
  await new Promise((resolve) => setTimeout(resolve, SETTLED_MS));
  check();
  return result;
}
