/* How screens read and change things. Every action makes every shown query read again. */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AnyModule } from "../core/contract.ts";
import type { Given, Shape } from "../core/fields.ts";
import { Refusal } from "../core/refusal.ts";
import { useShownCurrency } from "./app-context.ts";
import { type Client, Unreachable } from "./client.ts";
import { finishDraft } from "./kept.ts";
import { lastUse, startSave, untilShown, watchPresses } from "./presses.ts";
import { dismiss, report, type Save, send, start, type Writing } from "./saves.ts";

type Run = Client["run"];

interface Data {
  client: Client;
  /** A new function after every change, which is what makes queries run again. */
  read: Run;
  refresh(): void;
  /** Like refresh, but waits until nothing is being typed or asked. */
  refreshWhenFree(): void;
  /**
   * While something is typed or asked, changes from outside wait, so a record that someone else
   * deleted does not take the text with it. Saving says what happened. Returns how to let go.
   */
  hold(): () => void;
  /** From when the page is, while it cannot be read again. Null when it is up to date. */
  behindSince: number | null;
  fallBehind(since: number): void;
  /** Reads again when that is due and in no one's way. See useMinute. */
  readByItself(): void;
  /** The person this screen was drawn for. Goes along with every save. */
  shownTo: { current: string | undefined };
  /** Why a save was turned down, when its button is gone because the page was read again. */
  leftOver: Problem | null;
  leaveOver(problem: Problem | null): void;
  /**
   * After a refusal that brings new facts to the page, presses do not count for a moment. A second
   * press that was already on its way would otherwise say yes to what nobody has read.
   */
  pause: Pause;
  /** Shows a short message for a few seconds, and has screen readers say it. */
  say(message: string): void;
  said: string;
}

const DataContext = createContext<Data | null>(null);

const SAID_FOR_MS = 4000;

/** How long an open page waits before it reads again. */
const MINUTE_MS = 60_000;
/** How often it looks whether that is due. Someone may be busy just then. */
const LOOK_EVERY_MS = 5000;

/**
 * This only keeps the second half of a double press apart from a new decision. It is not the time
 * to read: the reason stays until the next press that counts, however long that takes.
 */
const PAUSE_MS = 2000;
/** Someone who keeps pressing, or holds the key down, first has to stop for this long. */
const QUIET_MS = 1000;

interface Pause {
  isOn: boolean;
  /** Someone pressed during the pause, which is said next to the reason. */
  wasPressed: boolean;
  begin(): void;
  /** Whether it is still going on. */
  isEarly(): boolean;
  /** For a press: whether it comes too soon to count. */
  stops(): boolean;
}

function usePause(): Pause {
  const until = useRef(0);
  // Another page is another question, so the pause is only for the page that was refused.
  const address = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [isOn, setIsOn] = useState(false);
  const [wasPressed, setWasPressed] = useState(false);

  const lastFor = useCallback((ms: number) => {
    until.current = Math.max(until.current, performance.now() + ms);
    setIsOn(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setIsOn(false), until.current - performance.now());
  }, []);
  const begin = useCallback(() => {
    address.current = window.location.hash;
    lastFor(PAUSE_MS);
  }, [lastFor]);
  const isEarly = useCallback(
    () => performance.now() < until.current && address.current === window.location.hash,
    [],
  );
  const stops = useCallback(() => {
    const isTooSoon = isEarly();
    if (isTooSoon) lastFor(QUIET_MS);
    setWasPressed(isTooSoon);
    return isTooSoon;
  }, [isEarly, lastFor]);

  useEffect(() => {
    const end = () => {
      until.current = 0;
      clearTimeout(timer.current);
      setIsOn(false);
      setWasPressed(false);
    };
    window.addEventListener("hashchange", end);
    return () => {
      window.removeEventListener("hashchange", end);
      clearTimeout(timer.current);
    };
  }, []);
  return useMemo(
    () => ({ isOn, wasPressed, begin, isEarly, stops }),
    [isOn, wasPressed, begin, isEarly, stops],
  );
}

export function DataProvider({ client, children }: { client: Client; children: ReactNode }) {
  const pause = usePause();
  const { begin, isEarly } = pause;
  const [behindSince, setBehindSince] = useState<number | null>(null);
  const readAt = useRef(0);
  // What is asked during the pause is news for the reader, so the pause starts over with the
  // answer. A slow connection does not use it up.
  const newRead = useCallback(
    (byItself = false): Run => {
      const since = performance.now();
      let hasFailed = false;
      readAt.current = since;
      return async (...request) => {
        const asked = isEarly() ? window.location.hash : null;
        const isShown = untilShown();
        // Once someone does something here, what is read next is read for them.
        const nobodyAsked = byItself && lastUse() < since;
        const [moduleId, name, input] = request;
        try {
          const answer = await (nobodyAsked && client.readByItself
            ? client.readByItself(moduleId, name, input)
            : client.run(...request));
          if (!hasFailed) setBehindSince(null);
          return answer;
        } catch (error) {
          hasFailed = true;
          throw error;
        } finally {
          if (asked === window.location.hash) begin();
          isShown();
        }
      };
    },
    [client, begin, isEarly],
  );
  const [read, setRead] = useState(() => newRead());
  useEffect(watchPresses, []);
  const [said, say] = useState("");
  const [leftOver, leaveOver] = useState<Problem | null>(null);
  useEffect(() => {
    const forget = () => {
      leaveOver(null);
      // Another page is read anew, and says itself when that fails.
      setBehindSince(null);
    };
    window.addEventListener("hashchange", forget);
    return () => window.removeEventListener("hashchange", forget);
  }, []);

  const shownTo = useRef<string | undefined>(undefined);
  const waiting = useRef({ holds: 0, isBehind: false });

  const refresh = useCallback(() => {
    waiting.current.isBehind = false;
    setRead(() => newRead());
  }, [newRead]);
  const hold = useCallback(() => {
    waiting.current.holds += 1;
    return () => {
      waiting.current.holds -= 1;
      if (waiting.current.holds === 0 && waiting.current.isBehind) refresh();
    };
  }, [refresh]);
  const refreshWhenFree = useCallback(() => {
    if (waiting.current.holds === 0) refresh();
    else waiting.current.isBehind = true;
  }, [refresh]);
  const readByItself = useCallback(() => {
    const now = performance.now();
    const isDue = now - readAt.current >= MINUTE_MS && document.visibilityState === "visible";
    // Reading again would close an open list of choices.
    const isBusy =
      waiting.current.holds > 0 ||
      now - lastUse() < LOOK_EVERY_MS ||
      document.activeElement instanceof HTMLSelectElement;
    if (client.readByItself && isDue && !isBusy) setRead(() => newRead(true));
  }, [client, newRead]);
  const fallBehind = useCallback(
    (since: number) => setBehindSince((before) => Math.min(before ?? since, since)),
    [],
  );
  useEffect(
    () => client.onOutsideChange((atOnce) => (atOnce ? refresh() : refreshWhenFree())),
    [client, refresh, refreshWhenFree],
  );
  useEffect(() => {
    const timer = said ? setTimeout(() => say(""), SAID_FOR_MS) : undefined;
    return () => clearTimeout(timer);
  }, [said]);

  const data = useMemo(
    () => ({
      ...{ client, read, refresh, refreshWhenFree, hold, shownTo },
      ...{ leftOver, leaveOver, say, said, pause },
      ...{ behindSince, fallBehind, readByItself },
    }),
    [
      client,
      read,
      refresh,
      refreshWhenFree,
      hold,
      leftOver,
      said,
      pause,
      behindSince,
      fallBehind,
      readByItself,
    ],
  );
  return <DataContext value={data}>{children}</DataContext>;
}

/** Keeps the screen as it is while someone is typing or deciding. See "hold". */
export function useHold(isBusy: boolean): void {
  const { hold } = useData();
  useEffect(() => (isBusy ? hold() : undefined), [isBusy, hold]);
}

/** For the frame around every page: keeps a page that stays open up to date. */
export function useMinute(): void {
  const { readByItself } = useData();
  useEffect(() => {
    const timer = setInterval(readByItself, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  }, [readByItself]);
}

export function useData(): Data {
  const data = useContext(DataContext);
  if (!data) throw new Error("This needs a DataProvider around it");
  return data;
}

export interface Reading<T> {
  data?: T;
  error?: Error;
  retry(): void;
}

/** The answer to one question by name, read again after every change. */
export function useReading<T>(moduleId: string, name: string, input: unknown): Reading<T> {
  const { read, refresh, fallBehind } = useData();
  const key = JSON.stringify([moduleId, name, input]);
  const [answer, setAnswer] = useState<{ key: string; data?: T; error?: Error }>({ key: "" });
  /** What is on the page and from when. */
  const shown = useRef({ key: "", at: 0 });

  useEffect(() => {
    let wanted = true;
    const at = Date.now();
    const [toModule, operation, given] = JSON.parse(key);
    read(toModule, operation, given).then(
      (data) => {
        if (!wanted) return;
        shown.current = { key, at };
        setAnswer({ key, data: data as T });
      },
      (error) => {
        if (!wanted) return;
        // What is on screen stays there while the server is away, half typed forms included.
        if (error instanceof Unreachable && shown.current.key === key) {
          return fallBehind(shown.current.at);
        }
        shown.current = { key: "", at: 0 };
        setAnswer({ key, error });
      },
    );
    return () => {
      wanted = false;
    };
  }, [read, key, fallBehind]);

  const { data, error } = answer.key === key ? answer : {};
  return { data, error, retry: refresh };
}

export interface Problem {
  message: string;
  fields: Record<string, string>;
  /** The record changed since it was shown. The page has read it again. */
  isStale?: boolean;
  /** What an earlier try saved, when its answer never came. */
  savedRef?: string;
  pending?: Save;
  previouslySaved?: boolean;
}

/** A form passes its snapshot, never a request number. */
export type Typed = [currency?: string, form?: Writing];

export interface Acting<I, O> {
  /** Resolves to the result, or to null when it was turned down. "problem" then says why. */
  run(input: I, ...typed: Typed): Promise<{ result: O } | null>;
  busy: boolean;
  problem: Problem | null;
}

function toProblem(error: unknown): Problem {
  if (error instanceof Refusal) {
    const { message, fields, about } = error;
    return { message, fields, isStale: about.isStale, savedRef: about.ref };
  }
  if (error instanceof Unreachable) return { message: error.message, fields: {} };
  console.error(error);
  return { message: "Something went wrong and nothing was saved. Please try again.", fields: {} };
}

/**
 * Reading the page again can take a button away, such as "Mark as sent" on an invoice that someone
 * else just sent. Give this the reason that is shown at the button: it then stays on the page.
 */
export function useKeptReason(): (problem: Problem | null) => void {
  const { leaveOver, shownTo } = useData();
  const reason = useRef<{ problem: Problem; shownTo?: string; address: string } | null>(null);
  useEffect(
    () => () => {
      const last = reason.current;
      const isHere = last?.address === window.location.hash && last.shownTo === shownTo.current;
      if (last && isHere) leaveOver(last.problem);
    },
    [leaveOver, shownTo],
  );
  return useCallback(
    (problem) => {
      const address = window.location.hash;
      reason.current =
        problem && !problem.pending ? { problem, shownTo: shownTo.current, address } : null;
    },
    [shownTo],
  );
}

/** A check cannot write the entry, even if the earlier request never reached the server. */
export function useCheckSave() {
  const { client, refreshWhenFree, shownTo } = useData();
  return async (save: Save, separate = false) => {
    if (shownTo.current !== save.person) return;
    if (separate) save.separate = true;
    if (save.waiting) return;
    if (save.answer) {
      dismiss(save);
      return;
    }
    const reader = {};
    save.reader = reader;
    try {
      const answer = await send(client, save, "check", () => true);
      if (save.reader !== reader) return;
      if (answer.saved) save.separate = finishDraft(save) !== false;
      else save.separate = true;
      report(save, answer);
      refreshWhenFree();
    } catch (error) {
      if (save.reader === reader) report(save, undefined, whyUnknown(error));
    }
  };
}

function whyUnknown(error: unknown) {
  if (error instanceof Refusal) {
    if (error.about.isOtherPerson)
      return "Someone else was signed in when we tried to check this save.";
    if (error.kind === "signedOut") return "The session ended before we could check this save.";
    if (error.kind === "missing" || error.kind === "forbidden") return error.message;
  }
  return "Cannot reach the server.";
}

/** An answer may finish the original form only while that exact screen is still here. */
export function useActing<I, O>(moduleId: string, name: string, done?: string): Acting<I, O> {
  const { client, refresh, refreshWhenFree, say, shownTo, leaveOver, pause } = useData();
  const [busy, setBusy] = useState(false);
  const isBusy = useRef(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const keepReason = useKeptReason();
  const shown = useShownCurrency();
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  async function run(input: I, typedCurrency: string | undefined = shown, form?: Writing) {
    if (isBusy.current || pause.stops()) return null;
    isBusy.current = true;
    setBusy(true);
    setProblem(null);
    leaveOver(null);
    keepReason(null);
    const endSave = startSave();
    let saved = false;
    const person = shownTo.current;
    const page = window.location.hash;
    const left = () => !here.current || page !== window.location.hash || person !== shownTo.current;
    const reader = {};
    let record: Save | undefined;
    try {
      let result: unknown;
      // Passwords and account operations never enter the tab's drafts or save history.
      if (moduleId === "account" || !person) result = await client.run(moduleId, name, input);
      else {
        const currency = typedCurrency === shown ? shown : "";
        const dialog = document.querySelector("dialog[open] h2")?.textContent;
        const heading = document.querySelector("main h1")?.textContent;
        const title =
          dialog && heading && heading !== "Settings"
            ? `${dialog} (${heading})`
            : dialog || heading;
        const button =
          document.activeElement?.closest("button")?.textContent ??
          document.activeElement?.closest("label")?.querySelector("strong")?.textContent;
        const label = !form && button ? [title, button].filter(Boolean).join(": ") : title;
        const { save, retry, corrected } = start(
          { moduleId, name, person, input, currency, form, page },
          label || done || name,
        );
        const known = Boolean(save.answer);
        record = save;
        save.reader = reader;
        const answer = await send(
          client,
          save,
          corrected || known ? "check" : retry ? "retry" : "first",
          left,
        );
        saved = answer.saved;
        if (save.reader !== reader) return null;
        result = answer.result;
        if (left() || save.separate) {
          save.separate = !saved || finishDraft(save) !== false;
          report(save, answer);
          refreshWhenFree();
          return null;
        }
        if (!saved) {
          throw new Refusal(
            "conflict",
            `Not saved: ${save.label}. Check what you typed, then save again.`,
            {},
            { isStale: true },
          );
        }
        if (corrected || answer.changed || known) {
          const changed = answer.changed ? " It changed again. Check the current values." : "";
          const next = corrected ? " Your changes were not saved." : "";
          const advice = form?.entry
            ? " Is this a separate entry? Clear the form first."
            : " Review before saving again.";
          throw new Refusal(
            "conflict",
            `Your first try was saved: ${save.label}.${changed}${next}${advice}`,
            {},
            { isStale: true, ref: answer.ref },
          );
        }
        if (retry) {
          save.separate = true;
          report(save, answer);
        } else dismiss(save);
      }
      saved = true;
      if (done) say(done);
      refresh();
      return { result: result as O };
    } catch (error) {
      if (record) {
        if (record.reader !== reader) return null;
        if (!record.answer) {
          const reason = whyUnknown(error);
          report(record, undefined, reason);
          if (!left() && !record.separate)
            setProblem({
              message: `${reason} This may already be saved. Try again to check.`,
              fields: {},
              pending: record,
            });
          return null;
        }
        if (left() || record.separate) {
          record.separate = true;
          const failure = toProblem(error);
          report(
            record,
            record.answer,
            failure.isStale
              ? "The record changed before this arrived. Check it before trying again."
              : failure.message,
          );
          return null;
        }
        if (record.answer.saved && form?.entry) report(record, record.answer);
        else dismiss(record);
      }
      const found = toProblem(error);
      if (record?.answer?.saved) {
        found.previouslySaved = true;
        if (form?.entry) found.pending = record;
      }
      setProblem(found);
      if (error instanceof Refusal) {
        const { kind, about } = error;
        keepReason(found);
        const behind = kind === "conflict" || kind === "missing";
        if (behind) pause.begin();
        if (about.isStale) refresh();
        else if (behind && !about.isOtherPerson) refreshWhenFree();
      }
      return null;
    } finally {
      endSave(saved);
      isBusy.current = false;
      setBusy(false);
    }
  }
  return { run, busy, problem };
}

type InputOf<T> = T extends { input: infer S extends Shape } ? Given<S> : never;
type ResultOf<T> = T extends { run(...rest: never): infer R } ? Awaited<R> : never;

/** The queries and actions of one module, with their types: moduleApi<typeof module>("pipeline"). */
export function moduleApi<M extends AnyModule>(id: string) {
  return {
    useQuery<K extends keyof M["queries"] & string>(name: K, input: InputOf<M["queries"][K]>) {
      return useReading<ResultOf<M["queries"][K]>>(id, name, input);
    },
    /** "done" is what to say when it worked. */
    useAction<K extends keyof M["actions"] & string>(name: K, done?: string) {
      return useActing<InputOf<M["actions"][K]>, ResultOf<M["actions"][K]>>(id, name, done);
    },
  };
}
