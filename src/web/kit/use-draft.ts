/* What is being typed, kept safe while someone else changes the same record. */
import { useRef, useState } from "react";
import type { Shape } from "../../core/fields.ts";
import { useShownCurrency } from "../app-context.ts";
import { type Problem, useCheckSave, useHold } from "../data.tsx";
import { findKept, useKeeping, useKeptName } from "../kept.ts";
import { type Draft, mergeDraft, toDraft, toNextDraft } from "./draft.ts";

interface DraftOptions {
  shape: Shape;
  /** The record as the page shows it. */
  start: object;
  /** The version of that record. Left out for something new. */
  version?: unknown;
  /** Why the last save was turned down. */
  problem: Problem | null;
  /** The start values are only a suggestion, such as the whole amount that is owed. */
  suggests?: boolean;
  /** Tells this form from another one with the same fields on the same page. */
  name?: unknown;
}

/** What is there again when the same person comes back to the form. */
interface Kept {
  draft: Draft;
  from: Draft;
  seen: unknown;
  currency: string | undefined;
}

/** A picture is long, but one that was not changed is the same text and is not read through. */
const differs = (draft: Draft, from: Draft) =>
  Object.keys(draft).some(
    (name) =>
      draft[name] !== from[name] && JSON.stringify(draft[name]) !== JSON.stringify(from[name]),
  );

export function useDraft({ shape, start, version, problem, suggests, name }: DraftOptions) {
  const keptName = useKeptName(Object.keys(shape), name);
  const [kept] = useState(() => findKept<Kept>(keptName));
  const [draft, setDraft] = useState<Draft>(() => kept?.draft ?? toDraft(shape, start));
  // What the fields held before anything was typed, and the version that belongs to it. An old
  // draft must not look new after the page was read again, or it would undo someone else's change.
  const [from, setFrom] = useState(kept?.from ?? draft);
  const [seen, setSeen] = useState(kept ? kept.seen : version);
  const [isTouched, setIsTouched] = useState(Boolean(kept));
  const [isBack, setIsBack] = useState(Boolean(kept));
  const [isSaved, setIsSaved] = useState(false);
  const [savedNow, setSavedNow] = useState<Record<string, unknown>>({});
  const [replaces, setReplaces] = useState<readonly string[]>([]);
  const [answered, setAnswered] = useState<{ problem: Problem; original: Draft } | null>(null);
  const edits = useRef(0);
  useHold(isTouched);
  const isSecret = Object.values(shape).some(({ kind }) => kind === "password");
  const check = useCheckSave();
  // Without an answer it may have been saved, also when it was sent as the page suggested it.
  const isChanged = !isSecret && isTouched && differs(draft, from);
  const shown = useShownCurrency();
  const [typedIn, setTypedIn] = useState(kept?.currency);
  const currency = isTouched ? typedIn : shown;
  const { save, form, forget } = useKeeping(
    keptName,
    { draft, from, seen, currency } satisfies Kept,
    isChanged,
    empty,
  );
  function cancel() {
    forget();
    if (save) void check(save, true);
  }
  const [checkedCurrency, setCheckedCurrency] = useState<Problem | null>(null);
  if (currency !== shown && problem?.isStale && problem !== checkedCurrency) {
    setTypedIn(shown);
    setCheckedCurrency(problem);
  }

  function empty() {
    const latest = toDraft(shape, start);
    setDraft(latest);
    setFrom(latest);
    setSeen(version);
    setIsTouched(false);
    setIsBack(false);
    setSavedNow({});
    setReplaces([]);
  }

  const isBehind = version !== seen;
  // A form that stays open follows its record, but never takes away what is being typed.
  const follows = isBehind && (isSaved || !isTouched);
  // The save was turned down because of someone else's change. Now that the page shows it, the next
  // press is made knowing it. Only once: what changes after that is news again.
  const learns =
    isBehind &&
    !follows &&
    problem?.isStale &&
    (problem !== answered?.problem || problem.previouslySaved);
  if (follows || learns) {
    setSeen(version);
  }
  if (follows) {
    const latest = toNextDraft(shape, start, draft);
    setIsSaved(false);
    setFrom(latest);
    if (!isTouched) setDraft(latest);
  }
  if (learns) {
    // Back may already show our own save. Its refresh can then reveal a later edit.
    // Compare both with what we started from, not with the intervening save.
    const original = answered?.problem === problem ? answered.original : from;
    const merged = mergeDraft(shape, original, draft, start, problem.previouslySaved);
    setAnswered({ problem, original });
    setDraft(merged.draft);
    setFrom(merged.from);
    setReplaces(merged.replaces);
    if (!suggests) setSavedNow(merged.savedNow);
  }

  return {
    draft,
    /** The version to send: that of the record as this person knows it. */
    version: seen,
    currency,
    /** It was typed earlier, on a page that was left without saving. */
    isBack: (isBack && !problem?.previouslySaved) || Boolean(save?.answer),
    /** It was also sent from that page, and no answer came. */
    save,
    /** Give it to "run". */
    form: { ...form, entry: version === undefined || suggests },
    forget: cancel,
    /** Starts over from the record as it is now. */
    clear() {
      cancel();
      empty();
    },
    /** By field name, what someone else saved where this person typed something else. */
    savedNow,
    /** The lists in it that saving replaces as a whole. */
    replaces,
    change(name: string, value: unknown) {
      edits.current += 1;
      if (!isTouched) setTypedIn(shown);
      setIsTouched(true);
      setDraft((before) => ({ ...before, [name]: value }));
    },
    /** Call it as the draft is sent. It returns what to call once it is saved. */
    sending() {
      const sent = edits.current;
      return () => {
        forget();
        setIsBack(false);
        // What was typed while it was being saved is not saved yet.
        setIsTouched(edits.current !== sent);
        setIsSaved(true);
        setSavedNow({});
      };
    },
  };
}
