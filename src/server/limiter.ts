/* Slows down guessing: after a few free tries, each one doubles the wait. */
import { refuse } from "../core/refusal.ts";

const LONGEST_WAIT_MS = 15 * 60_000;
const FORGET_AFTER_MS = 60 * 60_000;
const MOST_KEYS = 10_000;

interface Tries {
  count: number;
  last: number;
  waitUntil: number;
}

export interface Limiter {
  /** Counts a try before it is checked, so many at the same moment count too. Refuses while waiting. */
  take(key: string, free: number): void;
  /** The try was right. */
  forget(key: string): void;
  /** The try was right, but earlier wrong ones still count. */
  giveBack(key: string): void;
}

/** Kept in memory: a restart forgets it, and nobody can lock an account for good. */
export function createLimiter(clock: () => Date): Limiter {
  const known = new Map<string, Tries>();

  function clean(now: number): void {
    for (const [key, { last }] of known) {
      if (now - last > FORGET_AFTER_MS || known.size > MOST_KEYS) known.delete(key);
    }
  }

  return {
    take(key, free) {
      const now = clock().getTime();
      clean(now);
      const { count, waitUntil } = known.get(key) ?? { count: 0, waitUntil: 0 };
      if (waitUntil > now) {
        const seconds = Math.ceil((waitUntil - now) / 1000);
        const wait = seconds > 90 ? `${Math.ceil(seconds / 60)} minutes` : `${seconds} seconds`;
        refuse("tooMany", `Too many failed attempts. Wait ${wait}, then try again.`);
      }
      const extra = count + 1 - free;
      const wait = extra > 0 ? Math.min(1000 * 2 ** extra, LONGEST_WAIT_MS) : 0;
      known.delete(key);
      known.set(key, { count: count + 1, last: now, waitUntil: now + wait });
    },
    forget: (key) => known.delete(key),
    giveBack(key) {
      const tries = known.get(key);
      if (tries) known.set(key, { ...tries, count: tries.count - 1, waitUntil: 0 });
    },
  };
}

/** One home or office often has a whole block of IPv6 addresses, so the first half counts. */
export function networkOf(address: string): string {
  const v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(address)?.[1];
  if (v4) return v4;
  const [start = "", end] = address.split("::");
  const groups = start.split(":").filter(Boolean);
  const rest = end === undefined ? [] : end.split(":").filter(Boolean);
  const zeros = Array(Math.max(0, 8 - groups.length - rest.length)).fill("0");
  return [...groups, ...zeros, ...rest].slice(0, 4).join(":");
}
