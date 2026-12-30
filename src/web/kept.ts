/*
 * What was being typed when the session ended, for when the same person signs in again. It is only
 * in the memory of this tab: a reload, closing the tab or signing out with the button ends it, and
 * so does anyone else who signs in.
 */
import { useEffect, useRef, useState } from "react";

const kept = new Map<string, unknown>();
let isOver = false;
let keptFor: string | null = null;

export function sessionEnded(): void {
  isOver = true;
}

export function sessionOf(personId: string): void {
  isOver = false;
  if (personId !== keptFor) kept.clear();
  keptFor = personId;
}

/** Whether a sign-in page took the place of something half typed. */
export function useHasKept(): boolean {
  const [has, setHas] = useState(false);
  // Not while drawing: what this page takes the place of is only kept as it goes away.
  useEffect(() => setHas(kept.size > 0), []);
  return has;
}

/** Tells one form from the others, on this page and elsewhere. The version may be another by then. */
export function useKeptName(...parts: unknown[]): string {
  const [address] = useState(() => window.location.hash);
  return JSON.stringify([address, parts], (key, value) => (key === "version" ? undefined : value));
}

export function findKept<T>(name: string): T | undefined {
  return kept.get(name) as T | undefined;
}

/** Give it what is typed, or null when there is nothing to keep. */
export function useKeeping(name: string, typed: unknown): void {
  const latest = useRef(typed);
  useEffect(() => {
    latest.current = typed;
  });
  useEffect(
    () => () => {
      if (isOver && latest.current !== null) kept.set(name, latest.current);
      else kept.delete(name);
    },
    [name],
  );
}
