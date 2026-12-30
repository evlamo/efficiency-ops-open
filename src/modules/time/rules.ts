/* What is true about logged hours, and who may decide about them. No reading or writing here. */
import { type Day, formatDay } from "../../core/days.ts";
import type { Tone } from "../../core/links.ts";
import { formatHundredths, sum } from "../../core/money.ts";
import { type Entry, STATES } from "./schema.ts";

const QUARTER = 25;
const FULL_DAY = 2400;

export function hoursText(hours: number): string {
  return `${formatHundredths(hours)} ${hours === 100 ? "hour" : "hours"}`;
}

export const hoursOf = (entries: readonly { hours: number }[]) =>
  sum(entries.map(({ hours }) => hours));

export function roundUpToQuarter(hours: number): number {
  return Math.ceil(hours / QUARTER) * QUARTER;
}

/** Problems by field, for the form. "alreadyLogged" is the rest of that person's day. */
export function problemsWith(
  entry: Pick<Entry, "day" | "hours">,
  { today, alreadyLogged }: { today: Day; alreadyLogged: number },
): Record<string, string> {
  const problems: Record<string, string> = {};
  const total = alreadyLogged + entry.hours;
  if (entry.day > today) problems.day = "Pick today or an earlier day.";
  if (entry.hours % QUARTER !== 0) problems.hours = "Use quarter hours, like 1.25 or 1.5.";
  else if (total > FULL_DAY) {
    problems.hours = `That adds up to ${hoursText(total)} on ${formatDay(entry.day)}. A day has only 24.`;
  }
  return problems;
}

/** "correct" is sending back or reopening. */
export type Decision = "approve" | "correct";

/** Why this person may not decide about these hours. Null when they may. */
export function whyNotDecide(
  decision: Decision,
  entry: Pick<Entry, "personId" | "enteredBy">,
  deciderId: string,
): string | null {
  if (entry.personId === deciderId) return "Someone else has to approve your own hours.";
  if (decision === "approve" && entry.enteredBy === deciderId) {
    return "You entered these hours, so someone else has to approve them.";
  }
  return null;
}

/** Only a job from a deal has a quote. Saying so on any other would send someone looking for it. */
export const fixedPriceText = (hasQuote: boolean) =>
  hasQuote ? "Covered by the quote" : "Fixed price";

/** The state in words. What happened after approval is read from other records, never stored. */
export function statusOf(
  { state, charge }: Pick<Entry, "state" | "charge">,
  { billed, fixedPrice, hasQuote }: { billed: boolean; fixedPrice: boolean; hasQuote: boolean },
): { state: string; tone: Tone } {
  if (state === "waiting") return { state: STATES.waiting, tone: "warn" };
  if (state === "sentBack") return { state: STATES.sentBack, tone: "bad" };
  if (billed) return { state: "On an invoice", tone: "good" };
  if (!charge) return { state: "Not charged", tone: "neutral" };
  if (fixedPrice) return { state: fixedPriceText(hasQuote), tone: "neutral" };
  return { state: STATES.approved, tone: "good" };
}

type Details = Pick<Entry, "hours" | "day" | "note"> & { jobNumber: string };

/** What an edit changed, for the history. */
export function changeText(before: Details, after: Details): string {
  const changes: string[] = [];
  if (before.hours !== after.hours) {
    changes.push(`${hoursText(before.hours)} to ${formatHundredths(after.hours)}`);
  }
  if (before.day !== after.day) changes.push(`${formatDay(before.day)} to ${formatDay(after.day)}`);
  if (before.jobNumber !== after.jobNumber) {
    changes.push(`${before.jobNumber} to ${after.jobNumber}`);
  }
  if (before.note !== after.note) changes.push("what was done");
  return changes.length > 0 ? `Changed ${changes.join(", ")}` : "Saved again without changes";
}
