/* Unsaved text lives in this tab. Unanswered saves live separately, even across sign-in. */
import { createContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { changed, dismiss, forForm, forgetSaves, type Save, useSaves } from "./saves.ts";

const kept = new Map<string, unknown>();
let reopening: Save | undefined;
const open = new Map<string, { typed: unknown; empty(): void }>();
let turn = { personId: "" };
export function sessionOf(personId: string) {
  if (personId === turn.personId) return;
  reopening = undefined;
  kept.clear();
  turn = { personId };
}
export function forgetTyped() {
  reopening = undefined;
  kept.clear();
  open.clear();
  forgetSaves();
  turn = { ...turn };
  setWarning();
}
function warn(event: BeforeUnloadEvent) {
  event.preventDefault();
}
function setWarning() {
  if (kept.size || [...open.values()].some((form) => form.typed))
    window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
}
export function useHasKept() {
  const [has, setHas] = useState(false);
  useEffect(() => setHas(kept.size > 0), []);
  return has;
}
function formName(parts: unknown[]) {
  return JSON.stringify(
    [window.location.hash.replace(/^#\/settings$/, "#/settings/company"), parts],
    (key, value) => (key === "version" ? undefined : value),
  );
}
export function wantsForm(...parts: unknown[]) {
  return reopening?.form?.name === formName(parts);
}
export function useKeptName(...parts: unknown[]) {
  const [name] = useState(() => formName(parts));
  return name;
}
export function findKept<T>(name: string): T | undefined {
  return (kept.get(name) ?? forForm(turn.personId, name)?.form?.typed) as T | undefined;
}

/** A late answer may clear only its own, unchanged draft. It cannot take a correction with it. */
export function finishDraft(save: Save) {
  if (save.separate || !save.form || turn.personId !== save.person) return;
  const { name, typed } = save.form;
  const here = open.get(name);
  const latest = here?.typed ?? kept.get(name);
  if (latest && JSON.stringify(latest) !== JSON.stringify(typed)) return false;
  kept.delete(name);
  if (here) {
    here.typed = null;
    here.empty();
  }
  setWarning();
}
export function restore(save: Save) {
  const form = save.form;
  if (!form) return false;
  const latest = open.get(form.name)?.typed ?? kept.get(form.name);
  if (latest && JSON.stringify(latest) !== JSON.stringify(form.typed)) return false;
  reopening = save;
  kept.set(form.name, form.typed);
  setWarning();
  return true;
}

/** Include the suggested values too: people can send them without typing a single letter. */
export function useKeeping(name: string, typed: unknown, dirty: boolean, empty: () => void) {
  const [mine] = useState(() => turn);
  useSaves(mine.personId);
  const save = forForm(mine.personId, name);
  useLayoutEffect(() => {
    if (!save) return;
    save.shown = true;
    changed();
    return () => {
      save.shown = false;
      changed();
    };
  }, [save]);
  const latest = useRef({ typed: null as unknown, empty });
  useLayoutEffect(() => {
    latest.current.typed = dirty || save ? typed : null;
    latest.current.empty = empty;
    setWarning();
  });
  useLayoutEffect(() => {
    const form = latest.current;
    // A module or a particular action may no longer be available. Keep the notice
    // and its original input until the form actually opens.
    if (reopening?.form?.name === name) {
      dismiss(reopening);
      reopening = undefined;
    }
    open.set(name, form);
    setWarning();
    return () => {
      open.delete(name);
      if (mine === turn) {
        if (form.typed) kept.set(name, form.typed);
      }
      setWarning();
    };
  }, [mine, name]);
  return {
    save,
    form: { name, typed },
    forget() {
      latest.current.typed = null;
      kept.delete(name);
      setWarning();
    },
  };
}

export const CancelContext = createContext<{ forget(): void; busy: boolean } | undefined>(
  undefined,
);
