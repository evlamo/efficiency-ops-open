/* What Pipeline adds to screens and modules it does not own. */

import type { Listeners, Lists } from "../../core/contract.ts";
import { daysBetween, relativeDay } from "../../core/days.ts";
import { type Attention, moneyFigures, type RecordSummary } from "../../core/links.ts";
import { canLookAfter, shownDeal } from "./queries.ts";
import { isOpen, linesOf, STAGE_TONES, totalOf } from "./rules.ts";
import { type Deal, type PipelineCtx, pipeline, STAGES } from "./schema.ts";

const WARN_DAYS = 5;

function summarize(ctx: PipelineCtx, deal: Deal): RecordSummary {
  const { totalCents } = totalOf(deal);
  const { currency } = shownDeal(ctx, deal);
  return {
    ref: `pipeline/${deal.id}`,
    title: [deal.quoteNumber, deal.title].filter(Boolean).join(" "),
    state: STAGES[deal.stage],
    tone: STAGE_TONES[deal.stage],
    day: deal.closedOn ?? deal.sentOn,
    currency,
    ...(totalCents > 0 ? { amountCents: totalCents } : { note: "No quote yet" }),
  };
}

/** A discount that no one can approve now. Told to whoever can send it or lower it. */
function stuckDiscount(ctx: PipelineCtx, deal: Deal): Attention | null {
  if (ctx.links.approvals || deal.stage !== "new" || deal.discountState !== "waiting") return null;
  const maySend = ctx.can("bigDiscounts");
  if (!maySend && deal.ownerId !== ctx.person.id) return null;
  const way = maySend ? "Send the quote or lower it" : "Lower it or ask an owner to send it";
  return {
    ref: `pipeline/${deal.id}`,
    text: `Discount is waiting, and Approvals is off. ${way}`,
    detail: deal.title,
    tone: "warn",
  };
}

/** One line about a deal that needs a hand, or null when it can wait. */
function needsHand(ctx: PipelineCtx, deal: Deal): Attention | null {
  const about = { ref: `pipeline/${deal.id}`, detail: deal.title };
  if (deal.stage === "new" && deal.discountState === "approved") {
    return { ...about, text: "Discount approved. Send the quote", tone: "good" };
  }
  if (deal.stage === "new" && deal.discountState === "declined") {
    return { ...about, text: "Discount declined. Change the quote", tone: "bad" };
  }
  if (deal.stage !== "quoted" || !deal.validUntil) return null;
  const daysLeft = daysBetween(ctx.today, deal.validUntil);
  if (daysLeft > WARN_DAYS) return null;
  const verb = daysLeft < 0 ? "expired" : "expires";
  return {
    ...about,
    text: `Quote ${verb} ${relativeDay(deal.validUntil, ctx.today)}. Call the customer`,
    tone: daysLeft < 0 ? "bad" : "warn",
  };
}

/** Everyone in the office is told, because the one who would be cannot open the deal anymore. */
function withoutCaretaker(ctx: PipelineCtx, deal: Deal): Attention | null {
  const person = ctx.base.person(deal.ownerId);
  if (canLookAfter(person)) return null;
  const text = `${person.name} can no longer open deals. Assign this one to someone else`;
  return { ref: `pipeline/${deal.id}`, text, detail: deal.title, tone: "warn" };
}

export const lists: Lists<typeof pipeline> = {
  currencyAmounts: (ctx) =>
    ctx.tables.deals
      .list()
      .filter((deal) => !deal.sentOn && deal.lines.length > 0)
      .map((deal) => ({
        kind: "Draft quotes and estimates",
        id: deal.id,
        revision: deal.version,
        cents:
          totalOf(deal).totalCents || deal.lines.find((line) => line.unitCents)?.unitCents || 0,
      })),

  attention: (ctx) =>
    ctx.tables.deals
      .list()
      .map((deal) => {
        const stuck = stuckDiscount(ctx, deal);
        if (deal.ownerId === ctx.person.id) return stuck ?? needsHand(ctx, deal);
        return isOpen(deal) ? (withoutCaretaker(ctx, deal) ?? stuck) : null;
      })
      .filter((item) => item !== null),

  figures(ctx) {
    const quoted = ctx.tables.deals.list({ stage: "quoted" });
    const sent = quoted.map((deal) => ({
      currency: shownDeal(ctx, deal).currency,
      cents: totalOf(deal).totalCents,
    }));
    const unsent = ctx.tables.deals.list({ stage: "new" }).length;
    return [
      ...moneyFigures(sent, { label: "Quotes sent", path: "pipeline" }),
      { label: "Deals to quote", value: unsent, kind: "count", path: "pipeline" },
    ];
  },

  related(ctx, to) {
    const toSummary = (deal: Deal) => summarize(ctx, deal);
    if ("jobId" in to) {
      return { records: ctx.tables.deals.list({ jobId: to.jobId }).map(toSummary) };
    }
    const records = ctx.tables.deals.list({ customerId: to.customerId }).reverse().map(toSummary);
    const path = `pipeline/new?customer=${to.customerId}`;
    return ctx.can("edit") ? { records, start: { label: "New deal", path } } : { records };
  },

  /** The quoted price of won, fixed-price deals. One ref for all lines: a deal is billed whole. */
  billable: (ctx, customerId) =>
    ctx.tables.deals
      .list({ customerId, stage: "won" })
      .filter((deal) => deal.jobId && ctx.base.job(deal.jobId).billing === "fixed")
      .flatMap((deal) =>
        linesOf(deal).map((line) => ({
          ...line,
          ref: `pipeline/${deal.id}`,
          jobId: deal.jobId,
          coveredByQuote: false,
          taxPercent: deal.taxPercent,
        })),
      ),

  guide(ctx) {
    const deal = ctx.tables.deals.find("willow-lighting");
    if (!deal) return [];
    const path = `pipeline/${deal.id}`;
    return [
      {
        order: 20,
        text: "Send the quote for the dental office lighting",
        path,
        done: deal.sentOn !== null,
      },
      {
        order: 30,
        text: "The customer said yes. Mark the deal as won",
        path,
        done: deal.stage === "won",
      },
    ];
  },

  describe(ctx, id) {
    const deal = ctx.tables.deals.find(id);
    return deal ? summarize(ctx, deal) : null;
  },
};

export const on: Listeners<typeof pipeline> = {
  "approval.decided"(ctx, { ref, approved }) {
    const [moduleId, id = ""] = ref.split("/");
    const deal = moduleId === pipeline.id ? ctx.tables.deals.find(id) : undefined;
    if (deal?.discountState !== "waiting") return;
    ctx.tables.deals.change(id, { discountState: approved ? "approved" : "declined" });
    ctx.history(ref, `The discount was ${approved ? "approved" : "declined"}`);
  },

  /** While Approvals was off, quotes may have been changed or sent. Clear requests nobody needs. */
  "module.on"(ctx) {
    const { approvals } = ctx.links;
    const waiting = approvals?.waitingFor(pipeline.id) ?? [];
    for (const ref of waiting) {
      const deal = ctx.tables.deals.find(ref.split("/")[1] ?? "");
      if (deal?.discountState !== "waiting") approvals?.withdraw(ref, "No longer needed");
    }
  },
};
