/* When a visit is, and when two visits clash. No reading or writing here. */
import { addDays, type Day, formatDay, formatTime, momentAt, timeExists } from "../../core/days.ts";
import type { Tone } from "../../core/links.ts";
import type { Visit } from "./schema.ts";

const MS_PER_HOUR = 3_600_000;
const MAX_HOURS = 16;

export const STATE_TONES = {
  booked: "info",
  finished: "good",
  cancelled: "neutral",
} as const satisfies Record<Visit["state"], Tone>;

/** Why a visit in this state cannot be moved, cancelled or finished. */
export const CLOSED = {
  finished: "This visit is finished. Reopen it first.",
  cancelled: "This visit was canceled. Book a new one.",
} as const satisfies Record<Exclude<Visit["state"], "booked">, string>;

/** Work on a done job may still be marked finished. Work that was called off may not. */
export const JOB_CANCELLED =
  "This job was canceled, so its visit cannot be finished. The office can reopen the job.";

/** What is stored: the wall clock at the company, and the day the visit starts. */
export type Slot = Pick<Visit, "day" | "start" | "end">;

/** Real time, in milliseconds since 1970 in UTC. The end itself is not part of it. */
export interface Span {
  start: number;
  end: number;
}

/** The day the visit ends: the next one when it runs past midnight. */
export function endDay({ day, start, end }: Slot): Day {
  return end <= start ? addDays(day, 1) : day;
}

export function spanOf(slot: Slot, timeZone: string): Span {
  const start = momentAt(slot.day, slot.start, timeZone).getTime();
  const end = momentAt(endDay(slot), slot.end, timeZone).getTime();
  // A new company time zone can skip the start of a saved visit, which moves it past the end.
  return { start, end: Math.max(start, end) };
}

/** Clashes are only ever found here. Touching end to end is not one. */
export function overlaps(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

/** True for a visit on this day, also when it only runs into it from the night before. */
export function touchesDay(slot: Slot, day: Day, timeZone: string): boolean {
  const start = momentAt(day, "00:00", timeZone).getTime();
  const end = momentAt(addDays(day, 1), "00:00", timeZone).getTime();
  return overlaps(spanOf(slot, timeZone), { start, end });
}

/** Real time from start to end, in hundredths of an hour. */
export function hoursOf(slot: Slot, timeZone: string): number {
  const { start, end } = spanOf(slot, timeZone);
  return Math.round(((end - start) * 100) / MS_PER_HOUR);
}

export function byStart(a: Slot, b: Slot): number {
  return a.day.localeCompare(b.day) || a.start.localeCompare(b.start);
}

export function formatTimes({ start, end }: Pick<Slot, "start" | "end">): string {
  return `${formatTime(start)} to ${formatTime(end)}`;
}

/** The day shows its year when that is not this year. */
export function formatSlot(slot: Slot, today: Day): string {
  const year = slot.day.slice(0, 4);
  const inOtherYear = year !== today.slice(0, 4);
  return `${formatDay(slot.day)}, ${inOtherYear ? `${year}, ` : ""}${formatTimes(slot)}`;
}

/** Why a visit cannot be planned at this time, by field. Empty when it can. */
export function slotProblems(
  slot: Slot,
  { today, timeZone }: { today: Day; timeZone: string },
): Record<string, string> {
  const problems: Record<string, string> = {};
  const skipped = "Clocks move ahead that night, so this time does not exist. Pick another.";
  const { start, end } = spanOf(slot, timeZone);

  if (slot.day < today) problems.day = "Pick today or a later day.";
  if (!timeExists(slot.day, slot.start, timeZone)) problems.start = skipped;
  if (slot.start === slot.end) problems.end = "The end time must be different from the start time.";
  else if (!timeExists(endDay(slot), slot.end, timeZone)) problems.end = skipped;
  else if (end - start > MAX_HOURS * MS_PER_HOUR) {
    problems.end = "A visit cannot be longer than 16 hours. Check the times.";
  }
  return problems;
}
