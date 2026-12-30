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
import { randomId } from "../core/random.ts";
import { Refusal } from "../core/refusal.ts";
import { type Client, Unreachable } from "./client.ts";
import { hasSaved, lastPress, untilShown, watchPresses } from "./presses.ts";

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
  // What is asked during the pause is news for the reader, so the pause starts over with the
  // answer. A slow connection does not use it up.
  const newRead = useCallback((): Run => {
    return async (...request) => {
      const asked = isEarly() ? window.location.hash : null;
      const isShown = untilShown();
      try {
        return await client.run(...request);
      } finally {
        if (asked === window.location.hash) begin();
        isShown();
      }
    };
  }, [client, begin, isEarly]);
  const [read, setRead] = useState(newRead);
  useEffect(watchPresses, []);
  const [said, say] = useState("");
  const [leftOver, leaveOver] = useState<Problem | null>(null);
  useEffect(() => {
    const forget = () => leaveOver(null);
    window.addEventListener("hashchange", forget);
    return () => window.removeEventListener("hashchange", forget);
  }, []);

  const shownTo = useRef<string | undefined>(undefined);
  const waiting = useRef({ holds: 0, isBehind: false });

  const refresh = useCallback(() => {
    waiting.current.isBehind = false;
    setRead(newRead);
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
    }),
    [client, read, refresh, refreshWhenFree, hold, leftOver, said, pause],
  );
  return <DataContext value={data}>{children}</DataContext>;
}

/** Keeps the screen as it is while someone is typing or deciding. See "hold". */
export function useHold(isBusy: boolean): void {
  const { hold } = useData();
  useEffect(() => (isBusy ? hold() : undefined), [isBusy, hold]);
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
  const { read, refresh } = useData();
  const key = JSON.stringify([moduleId, name, input]);
  const [answer, setAnswer] = useState<{ key: string; data?: T; error?: Error }>({ key: "" });

  useEffect(() => {
    let wanted = true;
    const [toModule, operation, given] = JSON.parse(key);
    read(toModule, operation, given).then(
      (data) => wanted && setAnswer({ key, data: data as T }),
      (error) => {
        // What is on screen stays there while the server is away, half typed forms included.
        const keep = (before: typeof answer) =>
          error instanceof Unreachable && before.key === key && before.data !== undefined;
        if (wanted) setAnswer((before) => (keep(before) ? before : { key, error }));
      },
    );
    return () => {
      wanted = false;
    };
  }, [read, key]);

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
}

export interface Acting<I, O> {
  /** Resolves to the result, or to null when it was turned down. "problem" then says why. */
  run(input: I): Promise<{ result: O } | null>;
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
      reason.current = problem && { problem, shownTo: shownTo.current, address };
    },
    [shownTo],
  );
}

/** One action by name, for what is not part of a module, such as signing in. */
export function useActing<I, O>(moduleId: string, name: string, done?: string): Acting<I, O> {
  const { client, refresh, refreshWhenFree, say, shownTo, leaveOver, pause } = useData();
  const [busy, setBusy] = useState(false);
  const isBusy = useRef(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // Kept until there is an answer, also when the text is corrected in between. So trying again
  // cannot do the same thing twice, and the server can say that the first try was saved.
  const receiptKey = useRef("");
  const keepReason = useKeptReason();

  async function run(input: I) {
    if (isBusy.current || pause.stops()) return null;
    isBusy.current = true;
    setBusy(true);
    setProblem(null);
    leaveOver(null);
    keepReason(null);
    receiptKey.current ||= randomId();
    const key = receiptKey.current;
    const press = lastPress();
    try {
      const result = (await client.run(moduleId, name, input, key, shownTo.current)) as O;
      receiptKey.current = "";
      hasSaved(press);
      if (done) say(done);
      refresh();
      return { result };
    } catch (error) {
      const found = toProblem(error);
      setProblem(found);
      if (error instanceof Refusal) {
        receiptKey.current = "";
        const { kind, about } = error;
        keepReason(found);
        // The page is behind. With the record gone or closed there may be no form to go back to,
        // so what was typed stays with the reason until the person leaves it.
        const isBehind = kind === "conflict" || kind === "missing";
        if (isBehind) pause.begin();
        if (about.isStale) refresh();
        else if (isBehind && !about.isOtherPerson) refreshWhenFree();
      }
      return null;
    } finally {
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
