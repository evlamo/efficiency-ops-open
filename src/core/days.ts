/* A day is "2026-03-09" in the company's time zone. A moment is a full UTC timestamp. */

export type Day = string;

const MS_PER_DAY = 86_400_000;

function toUtc(day: Day): Date {
  return new Date(`${day}T00:00:00Z`);
}

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = toUtc(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function dayOf(moment: Date, timeZone: string): Day {
  return new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(moment);
}

export function addDays(day: Day, count: number): Day {
  return new Date(toUtc(day).getTime() + count * MS_PER_DAY).toISOString().slice(0, 10);
}

/** The same day in another year. 29 February becomes the 28th where there is none. */
export function addYears(day: Day, count: number): Day {
  const year = String(Number(day.slice(0, 4)) + count).padStart(4, "0");
  const moved = `${year}${day.slice(4)}`;
  return isDay(moved) ? moved : `${year}-02-28`;
}

/** How many days from the first day to the second. Negative when the second is earlier. */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / MS_PER_DAY);
}

export function isWeekend(day: Day): boolean {
  const weekday = toUtc(day).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** 0 is today, or Monday if today is a weekend day. -1 is the last working day before today. */
export function workday(today: Day, offset: number): Day {
  let day = today;
  while (offset >= 0 && isWeekend(day)) day = addDays(day, 1);
  const step = offset < 0 ? -1 : 1;
  for (let left = Math.abs(offset); left > 0; ) {
    day = addDays(day, step);
    if (!isWeekend(day)) left -= 1;
  }
  return day;
}

/** Monday of the week this day is in. */
export function weekStart(day: Day): Day {
  return addDays(day, -((toUtc(day).getUTCDay() + 6) % 7));
}

/** What a wall clock in the given time zone shows, as "2026-03-09T14:30". */
function wallClock(moment: Date, timeZone: string): string {
  const options = { timeZone, dateStyle: "short", timeStyle: "short" } as const;
  return new Intl.DateTimeFormat("sv-SE", options).format(moment).replace(" ", "T");
}

/**
 * The moment a wall clock in the given time zone shows this day and time. When
 * the clocks go back and a time happens twice, it is the first one. When they
 * go forward and a time is skipped, it is as much later as the clocks moved.
 */
export function momentAt(day: Day, time: string, timeZone: string): Date {
  const wanted = `${day}T${time}`;
  const asUtc = new Date(`${wanted}Z`).getTime();
  // A clock change is never within a day of another one, so these are the two possible offsets.
  const [before = 0, after = 0] = [asUtc - MS_PER_DAY, asUtc + MS_PER_DAY].map(
    (near) => new Date(`${wallClock(new Date(near), timeZone)}Z`).getTime() - near,
  );
  const possible = [Math.max(before, after), Math.min(before, after)];
  const offset = possible.find(
    (candidate) => wallClock(new Date(asUtc - candidate), timeZone) === wanted,
  );
  return new Date(asUtc - (offset ?? before));
}

/** False for a time the clocks skip on this day. */
export function timeExists(day: Day, time: string, timeZone: string): boolean {
  return wallClock(momentAt(day, time, timeZone), timeZone) === `${day}T${time}`;
}

/** True for a time that comes twice on this day, because the clocks go back. */
export function timeRepeats(day: Day, time: string, timeZone: string): boolean {
  const first = momentAt(day, time, timeZone).getTime();
  // By an hour nearly everywhere, by half an hour on Lord Howe Island.
  return [30, 60].some(
    (minutes) => wallClock(new Date(first + minutes * 60_000), timeZone) === `${day}T${time}`,
  );
}

export function formatDay(day: Day, withYear = false): string {
  const shown = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: withYear ? undefined : "short",
    month: "short",
    day: "numeric",
  }).format(toUtc(day));
  // The browser would write the year 0026 as 26, which looks right and is not.
  return withYear ? `${shown}, ${day.slice(0, 4)}` : shown;
}

/** "14:30" as "2:30 PM". */
export function formatTime(time: string): string {
  const options = { timeZone: "UTC", hour: "numeric", minute: "2-digit" } as const;
  return new Intl.DateTimeFormat("en-US", options).format(new Date(`2026-01-01T${time}:00Z`));
}

export function formatMoment(moment: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(moment));
}

/** "today", "tomorrow", "in 4 days", "3 days ago". */
export function relativeDay(day: Day, today: Day): string {
  const distance = daysBetween(today, day);
  return new Intl.RelativeTimeFormat("en-US", { numeric: "auto" }).format(distance, "day");
}

/** True for a name such as "America/Chicago". */
export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
