/*
 * The second half of a double press never does a second thing. The first press can redraw the
 * page, and then another button stands under the same finger: the next person's hours, or "Mark as
 * won" where "Mark as sent" was. So a press does not count when it comes right after another one at
 * the same place, and that one saved something or was on something else. While something is being
 * saved, a press at that place does not count at all, however long it takes. Pressing the same
 * button quickly is fine as long as it saves nothing, such as "Next week".
 */

/** A slow double click takes half a second. Counted from when the page shows what was saved. */
const REPEAT_MS = 700;
/** A finger does not land on exactly the same spot twice. In pixels. */
const SAME_PLACE = 24;

interface Press {
  at: number;
  x: number;
  y: number;
  byKeys: boolean;
  on: Element | null;
}

let last: Press | null = null;

/** What a press started: still being saved, or just saved and maybe not on the page yet. */
interface Save {
  press: Press;
  isDone: boolean;
  /** The person did something else since, such as typing, so the next press is a new one. */
  isLeft: boolean;
}

const saves = new Set<Save>();

/** When a person last did something here: a press, a key, or the Back button. */
let usedAt = 0;
export const lastUse = (): number => usedAt;

const isRecent = (press: Press) => performance.now() - press.at < REPEAT_MS;

/** The browser presses the field of a label by itself, so both are the same thing. */
function pressedThing(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null;
  return target.closest("label")?.control ?? target.closest("button, a, input, select, textarea");
}

const isSamePlace = (one: Press, other: Press) =>
  one.byKeys
    ? other.byKeys
    : !other.byKeys && Math.hypot(one.x - other.x, one.y - other.y) <= SAME_PLACE;

/** Whether this press is one more for something that is being saved, or was just now. */
function repeatsSave(press: Press): boolean {
  for (const save of saves) {
    const { press: first, isDone, isLeft } = save;
    if (isDone && (isLeft || !isRecent(first))) {
      saves.delete(save);
      continue;
    }
    const isSameThing = !isDone && first.on !== null && first.on === press.on;
    if (!isSameThing && (isLeft || !isSamePlace(first, press))) continue;
    // Someone who keeps pressing first has to stop.
    first.at = press.at;
    return true;
  }
  return false;
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function onClick(event: MouseEvent): void {
  // The app itself presses a hidden link to save a file, for example.
  if (!event.isTrusted) return;
  const press: Press = {
    at: performance.now(),
    x: event.clientX,
    y: event.clientY,
    byKeys: event.detail === 0,
    on: pressedThing(event.target),
  };
  if (repeatsSave(press)) {
    stop(event);
    return;
  }
  if (last && isRecent(last) && isSamePlace(last, press)) {
    if (last.on !== press.on) stop(event);
    // Still the same press.
    last.at = press.at;
    return;
  }
  last = press;
  // A press on something else. What was saved before it is no longer what this person is pressing.
  for (const save of saves) if (save.isDone) saves.delete(save);
}

/* Someone who does something else in between means the next press. */

function doesSomethingElse(): void {
  last = null;
  for (const save of saves) save.isLeft = true;
}

function onKeyDown({ key }: KeyboardEvent): void {
  if (key !== "Enter" && key !== " ") doesSomethingElse();
}

function onInput({ target }: Event): void {
  // A checkbox says this about the press itself.
  const isPress = target instanceof HTMLInputElement && /^(checkbox|radio)$/.test(target.type);
  if (!isPress) doesSomethingElse();
}

function onPointerMove({ clientX, clientY }: PointerEvent): void {
  if (!last || last.byKeys) return;
  if (Math.hypot(last.x - clientX, last.y - clientY) > SAME_PLACE) last = null;
}

/** Starts watching the whole page. Returns how to stop. */
export function watchPresses(): () => void {
  const watching = new AbortController();
  const all = { capture: true, signal: watching.signal };
  const noteUse = (event: Event) => {
    if (event.isTrusted) usedAt = performance.now();
  };
  for (const kind of ["pointerdown", "keydown", "input", "hashchange"]) {
    window.addEventListener(kind, noteUse, all);
  }
  window.addEventListener("click", onClick, all);
  window.addEventListener("keydown", onKeyDown, all);
  window.addEventListener("input", onInput, all);
  window.addEventListener("pointermove", onPointerMove, all);
  return () => watching.abort();
}

/** For a save that starts now. Call the result with whether it was saved, once that is known. */
export function startSave(): (isSaved: boolean) => void {
  if (!last) return () => {};
  const save: Save = { press: last, isDone: false, isLeft: false };
  saves.add(save);
  return (isSaved) => {
    // After a refusal or a lost connection the next press counts at once.
    if (!isSaved) saves.delete(save);
    save.isDone = true;
    save.press.at = performance.now();
  };
}

/** For reading the page again after a save: call the result when the answer is there. */
export function untilShown(): () => void {
  const shows = [...saves].filter(({ isDone, press }) => isDone && isRecent(press));
  return () => {
    for (const { press } of shows) press.at = performance.now();
  };
}
