import { cloneElement, createElement, Fragment, isValidElement, type ReactNode } from "react";
import { keepDays } from "./dates.ts";

const TIME = "\\d{1,2}:\\d{2}[ \u202f][AP]M";
/** "2 days", "15% off", and at the end of a name also "10 foot piece". */
const COUNT = "\\d[\\d.,]*%? [a-z]{1,12}(?: [a-z]{1,12}$)?";
/** "walk-in", "J-104". A longer one may need its hyphens to fit. */
const HYPHENED = "\\b\\w{1,12}-\\w{1,12}\\b";

const WHOLE = new RegExp(
  `(valid until|${[`${TIME}(?: to ${TIME})?`, HYPHENED, COUNT].join("|")})`,
  "g",
);

/** Text that never breaks inside a day, a time, "9:00 AM to 1:00 PM", a number with its unit, or "walk-in". */
export function whole(text: ReactNode): ReactNode {
  // The words of a link, too.
  if (isValidElement<{ children?: ReactNode }>(text) && typeof text.props.children === "string") {
    return cloneElement(text, undefined, whole(text.props.children));
  }
  if (typeof text !== "string") return text;
  const kept = keepDays(text);
  const parts = kept.split(WHOLE);
  if (parts.length === 1) return kept;
  return createElement(
    Fragment,
    null,
    ...parts.map((part, index) =>
      index % 2 ? createElement("span", { className: "whole" }, part) : part,
    ),
  );
}
