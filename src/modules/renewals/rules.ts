/* Dates and costs of a contract. No reading or writing here. */

import { addDays, type Day, daysBetween, formatDay } from "../../core/days.ts";
import type { Tone } from "../../core/links.ts";
import { divideRounded } from "../../core/money.ts";
import type { Contract } from "./schema.ts";

type Dates = Pick<Contract, "renewsOn" | "noticeDays">;
type Terms = Pick<Contract, "renewsOn" | "termMonths" | "dayOfMonth">;

const MONTHS_IN_YEAR = 12;
/** Close enough for comparing notice with a term: 30 days on a monthly plan is fine. */
const DAYS_IN_MONTH = 30;

/** The last day to cancel. Never stored. */
export function cancelBy({ renewsOn, noticeDays }: Dates): Day {
  return addDays(renewsOn, -noticeDays);
}

/** Someone has to decide. Stays true after the last day to cancel, until they do. */
export function isDue(contract: Dates & Pick<Contract, "state">, today: Day, remindDays: number) {
  return contract.state === "active" && daysBetween(today, cancelBy(contract)) <= remindDays;
}

export function yearlyCents({ costCents, termMonths }: Pick<Contract, "costCents" | "termMonths">) {
  return divideRounded(costCents * MONTHS_IN_YEAR, termMonths);
}

export const STATE_TONES = {
  active: "good",
  cancelled: "neutral",
} as const satisfies Record<Contract["state"], Tone>;

/** Red once the last day to cancel has passed. */
export function decisionTone(contract: Dates, today: Day): Tone {
  return cancelBy(contract) < today ? "bad" : "warn";
}

export function noticeFits({
  noticeDays,
  termMonths,
}: Pick<Contract, "noticeDays" | "termMonths">) {
  return noticeDays <= termMonths * DAYS_IN_MONTH;
}

export function dayOfMonth(day: Day): number {
  return Number(day.slice(8));
}

/** Lands on the wanted day of the month, or on the last day of a month that is too short for it. */
export function addMonths(day: Day, count: number, wantedDay: number): Day {
  const months = Number(day.slice(0, 4)) * MONTHS_IN_YEAR + Number(day.slice(5, 7)) - 1 + count;
  const lastDay = dayOfMonth(addDays(firstOfMonth(months + 1), -1));
  return addDays(firstOfMonth(months), Math.min(wantedDay, lastDay) - 1);
}

/** Months are counted from year 0. */
function firstOfMonth(months: number): Day {
  const year = String(Math.floor(months / MONTHS_IN_YEAR)).padStart(4, "0");
  return `${year}-${String((months % MONTHS_IN_YEAR) + 1).padStart(2, "0")}-01`;
}

/** The next date after keeping it: whole terms later, at least a year, and after today. */
export function keptUntil({ renewsOn, termMonths, dayOfMonth: wantedDay }: Terms, today: Day): Day {
  let months = Math.ceil(MONTHS_IN_YEAR / termMonths) * termMonths;
  while (addMonths(renewsOn, months, wantedDay) <= today) months += termMonths;
  return addMonths(renewsOn, months, wantedDay);
}

/** When it ends if it is cancelled today. Past the last day to cancel, another term is charged. */
export function endIfCancelled(contract: Dates & Terms & Pick<Contract, "autoRenews">, today: Day) {
  const { renewsOn, noticeDays, termMonths, autoRenews } = contract;
  if (!autoRenews) return renewsOn < today ? today : renewsOn;
  let ends = renewsOn;
  for (let terms = 1; cancelBy({ renewsOn: ends, noticeDays }) < today; terms += 1) {
    ends = addMonths(renewsOn, terms * termMonths, contract.dayOfMonth);
  }
  return ends;
}

/** What it means that the last day to cancel has passed, or null while it has not. */
export function lateNote(contract: Dates & Pick<Contract, "autoRenews">, today: Day) {
  const lastDay = cancelBy(contract);
  if (lastDay >= today) return null;
  const cost = contract.autoRenews ? ", so they may charge you for another term" : "";
  return `The last day to cancel was ${formatDay(lastDay, true)}${cost}.`;
}

/** It does not renew by itself and its date went by, so it costs nothing anymore. */
export function hasRunOut(
  { state, renewsOn, autoRenews }: Pick<Contract, "state" | "renewsOn" | "autoRenews">,
  today: Day,
): boolean {
  return state === "active" && !autoRenews && renewsOn < today;
}

/** What happened when the date went by and nobody decided, or null. */
export function passedNote(
  { state, renewsOn, autoRenews }: Pick<Contract, "state" | "renewsOn" | "autoRenews">,
  today: Day,
): string | null {
  if (state !== "active" || renewsOn >= today) return null;
  return `It ${autoRenews ? "renewed" : "expired"} on ${formatDay(renewsOn, true)}`;
}
