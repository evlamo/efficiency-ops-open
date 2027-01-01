import { addDays, type Day, weekStart } from "../../core/days.ts";
import { someoneElseCanDecide } from "../../core/deciding.ts";
import { day, id, optional, ref } from "../../core/fields.ts";
import { lineCents, sum } from "../../core/money.ts";
import {
  type Decision,
  hoursOf,
  hoursText,
  roundUpToQuarter,
  statusOf,
  whyNotDecide,
} from "./rules.ts";
import { type Entry, type TimeCtx, time } from "./schema.ts";

export const refTo = (entry: Pick<Entry, "id">) => `time/${entry.id}`;

/** The office sees everyone's hours. Field workers see their own. */
export function maySee(ctx: TimeCtx, entry: Entry): boolean {
  return ctx.can("approve") || entry.personId === ctx.person.id;
}

/** Someone else's hours look to a field worker as if they were not there. */
export function getVisible(ctx: TimeCtx, entryId: string): Entry {
  const entry = ctx.tables.entries.get(entryId);
  return maySee(ctx, entry) ? entry : ctx.tables.entries.get("");
}

/** Whose hours to show. A field worker always gets their own, whatever they ask for. */
function personAsked(ctx: TimeCtx, personId: string | null) {
  return ctx.can("approve") && personId ? ctx.base.person(personId) : ctx.person;
}

/** The week that starts on the given Monday. */
export function entriesOfWeek(ctx: TimeCtx, personId: string, from: Day): Entry[] {
  const next = addDays(from, 7);
  return ctx.tables.entries
    .list({ personId })
    .filter((entry) => entry.day >= from && entry.day < next);
}

export const isFixedPrice = (ctx: TimeCtx, entry: Entry) =>
  ctx.base.job(entry.jobId).billing === "fixed";

/** A job that came from a deal has a quote that bills it. One added by hand has none. */
export const hasQuote = (ctx: TimeCtx, entry: Entry) =>
  Boolean(ctx.base.job(entry.jobId).sourceRef);

/** Fixed-price jobs with approved hours that no quote and no invoice bills. */
export function jobsWithoutQuote(ctx: TimeCtx) {
  const entries = ctx.tables.entries
    .list({ state: "approved", charge: true })
    .filter((entry) => !isBilled(ctx, entry) && isFixedPrice(ctx, entry) && !hasQuote(ctx, entry));
  return groupBy(entries, ({ jobId }) => jobId)
    .filter(([jobId]) => !ctx.links.invoices?.hasPriceOf(jobId))
    .map(([jobId, ofJob]) => ({ job: ctx.base.job(jobId), hours: hoursOf(ofJob) }));
}

/** Approved work the customer still has to be billed for. */
export function unbilledEntries(ctx: TimeCtx): Entry[] {
  return ctx.tables.entries
    .list({ state: "approved", charge: true })
    .filter((entry) => !isBilled(ctx, entry))
    .filter((entry) => !isFixedPrice(ctx, entry));
}

/** An unset rate follows Settings until an invoice takes the hours, and is then kept. */
export function rateOf(ctx: TimeCtx, entry: Entry): number {
  // Hours that version 0.1.0 put on an invoice have no rate of their own. The line cannot tell it:
  // people put several visits on one line, or make it a flat price.
  return entry.rateCents ?? ctx.settings.hourlyRateCents;
}

/** What these hours come to at their rate. For the office only. */
export function amountOf(ctx: TimeCtx, entry: Entry): number {
  return lineCents({ quantity: entry.hours, unitCents: rateOf(ctx, entry), taxable: false });
}

/** Only the signed-in person could decide, though the hours are theirs or typed in by them. */
export function isAlone(ctx: TimeCtx, decision: Decision, entry: Entry): boolean {
  if (whyNotDecide(decision, entry, ctx.person.id) === null) return false;
  // The person who worked the hours cannot decide about them, so they are nobody else's way out.
  const others = ctx.base.people().filter(({ id: personId }) => personId !== entry.personId);
  return !someoneElseCanDecide(others, time.permissions.approve.roles, ctx.person.id);
}

/** Why the signed-in person may not decide about these hours. Null when they may. */
export function whyNot(ctx: TimeCtx, decision: Decision, entry: Entry): string | null {
  return isAlone(ctx, decision, entry) ? null : whyNotDecide(decision, entry, ctx.person.id);
}

export const isBilled = (ctx: TimeCtx, entry: Entry) => ctx.claims.holder(refTo(entry)) !== null;

export const BILLED =
  "This is on an invoice, so it cannot change. Void or delete that invoice first.";

/** Why nobody can edit or remove these hours now. Null when they can. */
export function whyNotChange(ctx: TimeCtx, entry: Entry): string | null {
  if (isBilled(ctx, entry)) return BILLED;
  return entry.state === "approved"
    ? "These hours are approved. Ask the office to reopen them first."
    : null;
}

export function statusFor(ctx: TimeCtx, entry: Entry) {
  return statusOf(entry, {
    billed: isBilled(ctx, entry),
    fixedPrice: isFixedPrice(ctx, entry),
    hasQuote: hasQuote(ctx, entry),
  });
}

export function titleOf(ctx: TimeCtx, entry: Entry): string {
  return `${ctx.base.person(entry.personId).name}, ${hoursText(entry.hours)}`;
}

function jobLabel(ctx: TimeCtx, jobId: string): string {
  const { number, title } = ctx.base.job(jobId);
  return `${number} ${title}`;
}

/** Field by field, because everyone may read this. It must never hold a rate or an amount. */
function present(ctx: TimeCtx, entry: Entry) {
  return {
    id: entry.id,
    version: entry.version,
    personId: entry.personId,
    personName: ctx.base.person(entry.personId).name,
    isMine: entry.personId === ctx.person.id,
    jobId: entry.jobId,
    jobLabel: jobLabel(ctx, entry.jobId),
    day: entry.day,
    hours: entry.hours,
    note: entry.note,
    state: entry.state,
    status: statusFor(ctx, entry),
    reason: entry.reason,
    billed: isBilled(ctx, entry),
    whyNotChange: whyNotChange(ctx, entry),
  };
}

/** What only the office may know about an entry. */
function presentForOffice(ctx: TimeCtx, entry: Entry) {
  const holder = ctx.claims.holder(refTo(entry));
  const line = holder ? ctx.claims.line(refTo(entry)) : null;
  const isBillable =
    !holder &&
    entry.state === "approved" &&
    entry.charge &&
    !isFixedPrice(ctx, entry) &&
    rateOf(ctx, entry) > 0;
  return {
    /** Null until approved, and for work the customer does not pay by the hour. */
    billing: line
      ? {
          // A flat price on the invoice is not a price per hour.
          rateCents: line.quantity === entry.hours ? line.unitCents : null,
          amountCents: line.amountCents,
        }
      : isBillable
        ? { rateCents: rateOf(ctx, entry), amountCents: amountOf(ctx, entry) }
        : null,
    approvedByName: entry.approvedBy ? ctx.base.person(entry.approvedBy).name : "",
    whyNotCorrect: whyNot(ctx, "correct", entry),
    aloneToCorrect: isAlone(ctx, "correct", entry),
    invoice: holder ? ctx.collect.describe(holder) : null,
    billingCurrency: line?.currency ?? ctx.company.currency,
  };
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): [key: string, items: T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups];
}

const hoursAndAmount = (ctx: TimeCtx, entries: readonly Entry[]) => ({
  hours: hoursOf(entries),
  amountCents: sum(entries.map((entry) => amountOf(ctx, entry))),
});

export const queries = {
  /** One person's week, and everything of theirs that was sent back, from any week. */
  week: time.query({
    permission: "see",
    input: { personId: optional(ref("Who", "people")), of: day("Any day of the week") },
    run(ctx, input) {
      const person = personAsked(ctx, input.personId);
      const from = weekStart(input.of);
      const entries = entriesOfWeek(ctx, person.id, from);
      const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => {
        const date = addDays(from, offset);
        const ofDay = entries.filter((entry) => entry.day === date);
        return {
          day: date,
          hours: hoursOf(ofDay),
          entries: ofDay.map((entry) => present(ctx, entry)),
        };
      });
      const sentBack = ctx.tables.entries.list({ personId: person.id, state: "sentBack" });
      return {
        personId: person.id,
        personName: person.name,
        from,
        hours: hoursOf(entries),
        days,
        sentBack: sentBack.map((entry) => present(ctx, entry)),
      };
    },
  }),

  /** Hours from this person's visits that they have not logged yet, one line per job. */
  suggestions: time.query({
    permission: "see",
    input: { personId: optional(ref("Who", "people")), day: day("Day") },
    run(ctx, input) {
      const { id: personId } = personAsked(ctx, input.personId);
      const visits = ctx.links.scheduling?.visits(personId, input.day) ?? [];
      const logged = ctx.tables.entries.list({ personId, day: input.day });
      return groupBy(visits, ({ jobId }) => jobId)
        .filter(([jobId]) => !logged.some((entry) => entry.jobId === jobId))
        .filter(([jobId]) => ctx.base.job(jobId).state !== "cancelled")
        .map(([jobId, ofJob]) => ({
          jobId,
          jobLabel: jobLabel(ctx, jobId),
          hours: roundUpToQuarter(hoursOf(ofJob)),
        }));
    },
  }),

  /** Hours that need a yes, by person and week, oldest first. */
  waiting: time.query({
    permission: "approve",
    input: {},
    run(ctx) {
      const entries = ctx.tables.entries.list({ state: "waiting" });
      entries.sort((a, b) => a.day.localeCompare(b.day));
      return groupBy(entries, (entry) => `${entry.personId} ${weekStart(entry.day)}`).map(
        ([key, ofWeek]) => {
          const [personId = "", from = ""] = key.split(" ");
          return {
            personId,
            personName: ctx.base.person(personId).name,
            from,
            hours: hoursOf(ofWeek),
            /** Goes back with the yes, so the rate that is saved is the one on the page. */
            rateCents: ctx.settings.hourlyRateCents,
            entries: ofWeek.map((entry) => ({
              ...present(ctx, entry),
              charge: entry.charge,
              fixedPrice: isFixedPrice(ctx, entry),
              hasQuote: hasQuote(ctx, entry),
              whyNotApprove: whyNot(ctx, "approve", entry),
              isAlone: isAlone(ctx, "approve", entry),
            })),
          };
        },
      );
    },
  }),

  /** Approved work that is on no invoice, by customer and then by job. */
  unbilled: time.query({
    permission: "approve",
    input: {},
    run(ctx) {
      const entries = unbilledEntries(ctx);
      const customerOf = (entry: Entry) => ctx.base.job(entry.jobId).customerId;
      return {
        ...hoursAndAmount(ctx, entries),
        /** Some of these hours have no rate, so no invoice will offer them. */
        hoursWithoutRate: hoursOf(entries.filter((entry) => rateOf(ctx, entry) === 0)),
        withoutQuote: jobsWithoutQuote(ctx).map(({ job, hours }) => ({
          jobId: job.id,
          jobLabel: jobLabel(ctx, job.id),
          customerName: ctx.base.customer(job.customerId).name,
          hours,
        })),
        customers: groupBy(entries, customerOf).map(([customerId, ofCustomer]) => ({
          customerId,
          customerName: ctx.base.customer(customerId).name,
          ...hoursAndAmount(ctx, ofCustomer),
          jobs: groupBy(ofCustomer, ({ jobId }) => jobId).map(([jobId, ofJob]) => ({
            jobId,
            jobLabel: jobLabel(ctx, jobId),
            ...hoursAndAmount(ctx, ofJob),
            entries: ofJob.map((entry) => ({
              ...present(ctx, entry),
              amountCents: amountOf(ctx, entry),
            })),
          })),
        })),
      };
    },
  }),

  entry: time.query({
    permission: "see",
    input: { id: id("Hours") },
    run(ctx, input) {
      const entry = getVisible(ctx, input.id);
      return {
        entry: present(ctx, entry),
        office: ctx.can("approve") ? presentForOffice(ctx, entry) : null,
      };
    },
  }),
};
