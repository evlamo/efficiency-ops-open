/*
 * The second half of a double press never does a second thing. The first press can redraw the
 * page, and then another button stands under the same finger: the next person's hours, or "Mark as
 * won" where "Mark as sent" was. So a press does not count when it comes right after another one at
 * the same place, and that one saved something or was on something else. Pressing the same button
 * quickly is fine as long as it saves nothing, such as "Next week".
 */

/** A slow double click takes half a second. Counted from when the page shows what was saved. */
const REPEAT_MS = 700;
/** A finger does not land on exactly the same spot twice. In pixels. */
const SAME_PLACE = 24;

export interface Press {
  at: number;
  x: number;
  y: number;
  byKeys: boolean;
  on: Element | null;
  hasSaved: boolean;
}

let last: Press | null = null;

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

function onClick(event: MouseEvent): void {
  // The app itself presses a hidden link to save a file, for example.
  if (!event.isTrusted) return;
  const press: Press = {
    at: performance.now(),
    x: event.clientX,
    y: event.clientY,
    byKeys: event.detail === 0,
    on: pressedThing(event.target),
    hasSaved: false,
  };
  if (last && isRecent(last) && isSamePlace(last, press)) {
    if (last.hasSaved || last.on !== press.on) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    // Still the same press, so what it saves in the meantime is known for the next one too.
    last.at = press.at;
    return;
  }
  last = press;
}

/* Someone who does something else in between means the next press. */

function onKeyDown({ key }: KeyboardEvent): void {
  if (key !== "Enter" && key !== " ") last = null;
}

function onInput({ target }: Event): void {
  // A checkbox says this about the press itself.
  const isPress = target instanceof HTMLInputElement && /^(checkbox|radio)$/.test(target.type);
  if (!isPress) last = null;
}

function onPointerMove({ clientX, clientY }: PointerEvent): void {
  if (!last || last.byKeys) return;
  if (Math.hypot(last.x - clientX, last.y - clientY) > SAME_PLACE) last = null;
}

/** Starts watching the whole page. Returns how to stop. */
export function watchPresses(): () => void {
  const stop = new AbortController();
  const all = { capture: true, signal: stop.signal };
  window.addEventListener("click", onClick, all);
  window.addEventListener("keydown", onKeyDown, all);
  window.addEventListener("input", onInput, all);
  window.addEventListener("pointermove", onPointerMove, all);
  return () => stop.abort();
}

export const lastPress = (): Press | null => last;

/** The press that was under way as something was saved. */
export function hasSaved(press: Press | null): void {
  if (!press) return;
  press.hasSaved = true;
  press.at = performance.now();
}

/** For reading the page again after a save: call the result when the answer is there. */
export function untilShown(): () => void {
  const press = last;
  if (!press?.hasSaved || !isRecent(press)) return () => {};
  return () => {
    press.at = performance.now();
  };
}
