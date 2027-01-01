/* What Time and billing adds to screens and modules it does not own. */
import type { Listeners, Lists } from "../../core/contract.ts";
import { formatDay, weekStart } from "../../core/days.ts";
import type { Attention, RecordSummary } from "../../core/links.ts";
import {
  amountOf,
  entriesOfWeek,
  isFixedPrice,
  maySee,
  rateOf,
  refTo,
  statusFor,
  titleOf,
  unbilledEntries,
  whyNot,
} from "./queries.ts";
import { hoursOf, hoursText } from "./rules.ts";
import type { Entry, TimeCtx, time } from "./schema.ts";

const RECENT = 20;

/** Without an amount, because field workers see this too. */
function summarize(ctx: TimeCtx, entry: Entry): RecordSummary {
  return {
    ref: refTo(entry),
    title: titleOf(ctx, entry),
    ...statusFor(ctx, entry),
    day: entry.day,
  };
}

function sentBackToMe(ctx: TimeCtx): Attention[] {
  return ctx.tables.entries.list({ personId: ctx.person.id, state: "sentBack" }).map((entry) => ({
    ref: refTo(entry),
    text: `Check your ${hoursText(entry.hours)} on ${formatDay(entry.day)}`,
    detail: entry.reason,
    tone: "bad",
  }));
}

/** One line per person whose hours this person may approve. */
function toApprove(ctx: TimeCtx): Attention[] {
  const waiting = ctx.tables.entries
    .list({ state: "waiting" })
    .filter((entry) => whyNot(ctx, "approve", entry) === null);
  return [...new Set(waiting.map(({ personId }) => personId))].map((personId) => {
    const hours = hoursOf(waiting.filter((entry) => entry.personId === personId));
    return {
      ref: "time/approve",
      text: `Approve ${ctx.base.person(personId).name}'s hours`,
      detail: `${hoursText(hours)} to approve`,
      tone: "warn",
    };
  });
}

export const lists: Lists<typeof time> = {
  currencyAmounts(ctx) {
    return ctx.tables.entries.list({ state: "approved" }).map((entry) => {
      let kind = "Unbilled time entries";
      if (ctx.claims.holder(refTo(entry))) kind = "Billed hours";
      else if (!entry.charge) kind = "Hours not charged";
      else if (isFixedPrice(ctx, entry)) kind = "Hours on fixed-price jobs";
      const rate = rateOf(ctx, entry);
      return { kind, id: entry.id, cents: amountOf(ctx, entry) || rate, rate };
    });
  },
  attention: (ctx) => [...sentBackToMe(ctx), ...(ctx.can("approve") ? toApprove(ctx) : [])],

  figures(ctx) {
    if (ctx.can("approve")) {
      const value = hoursOf(unbilledEntries(ctx));
      return [{ label: "Hours to bill", value, kind: "hours", path: "time/unbilled" }];
    }
    const value = hoursOf(entriesOfWeek(ctx, ctx.person.id, weekStart(ctx.today)));
    return [{ label: "Your hours this week", value, kind: "hours", path: "time" }];
  },

  related(ctx, to) {
    if ("jobId" in to) {
      const records = ctx.tables.entries
        .list({ jobId: to.jobId })
        .filter((entry) => maySee(ctx, entry))
        .reverse()
        .sort((a, b) => b.day.localeCompare(a.day))
        .slice(0, RECENT)
        .map((entry) => summarize(ctx, entry));
      if (ctx.base.job(to.jobId).state === "cancelled") return { records };
      return { records, start: { label: "Log hours", path: `time/new?job=${to.jobId}` } };
    }
    if (!ctx.can("approve")) return { records: [] };
    const records = unbilledEntries(ctx)
      .filter((entry) => ctx.base.job(entry.jobId).customerId === to.customerId)
      .map((entry) => ({ ...summarize(ctx, entry), amountCents: amountOf(ctx, entry) }));
    return { records };
  },

  /** The core leaves out claimed work and fixed-price jobs, for every module alike. */
  billable(ctx, customerId) {
    if (!ctx.can("approve")) return [];
    return ctx.base
      .jobs({ customerId })
      .flatMap((job) => ctx.tables.entries.list({ jobId: job.id, state: "approved", charge: true }))
      .filter((entry) => rateOf(ctx, entry) > 0)
      .map((entry) => ({
        ref: refTo(entry),
        jobId: entry.jobId,
        description: `${formatDay(entry.day)}: ${entry.note || "Labor"}`,
        day: entry.day,
        quantity: entry.hours,
        unitCents: rateOf(ctx, entry),
        taxable: ctx.settings.taxHours,
        coveredByQuote: true,
      }));
  },

  guide(ctx) {
    const job = ctx.base.jobs({ sourceRef: "pipeline/willow-lighting" })[0];
    if (!job || !ctx.can("approve")) return [];
    const done = ctx.tables.entries.list({ jobId: job.id }).length > 0;
    return [{ order: 50, text: "Log hours on the job", path: `time/new?job=${job.id}`, done }];
  },

  describe(ctx, id) {
    const entry = ctx.tables.entries.find(id);
    if (!entry || !maySee(ctx, entry)) return null;
    // On its own it says which day, because the same person often works the same hours.
    return {
      ...summarize(ctx, entry),
      title: `${titleOf(ctx, entry)} on ${formatDay(entry.day)}`,
    };
  },
};

function entryWithoutRate(ctx: TimeCtx, ref: string) {
  const [module, id] = ref.split("/");
  const entry = module === "time" && id ? ctx.tables.entries.find(id) : undefined;
  return entry?.rateCents === null ? entry : undefined;
}

export const on: Listeners<typeof time> = {
  // Kept at the moment they are billed, so nothing done to the invoice line changes what the same
  // hours come to when they are billed again.
  "work.taken"(ctx, { ref }) {
    const entry = entryWithoutRate(ctx, ref);
    if (!entry || ctx.settings.hourlyRateCents <= 0) return;
    ctx.tables.entries.change(entry.id, { rateCents: ctx.settings.hourlyRateCents });
    ctx.history(ref, "Kept the hourly rate of the day they were billed");
  },
  /** Someone else would pay than on the page of whoever approves, so they look at it again. */
  "job.changed"(ctx, { id: jobId, what }) {
    for (const entry of ctx.tables.entries.list({ jobId, state: "waiting" })) {
      ctx.tables.entries.change(entry.id, {});
      ctx.history(refTo(entry), what);
    }
  },
};
