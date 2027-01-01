import { addDays, formatDay } from "../../core/days.ts";
import { id, text, version } from "../../core/fields.ts";
import { formatHundredths, formatMoney } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import { reviewAgain, reviewField, reviewOf } from "../../core/sender.ts";
import { canLookAfter, quoteDetails, sendStepFor } from "./queries.ts";
import { discountCents, isOpen, sumsOf, totalOf } from "./rules.ts";
import { type Deal, dealInput, type PipelineCtx, pipeline, quoteInput } from "./schema.ts";

const refTo = (deal: Pick<Deal, "id">) => `pipeline/${deal.id}`;
const which = { id: id("Deal"), version: version() };

/** With "seen" it is also refused when the deal changed since the person saw it. */
function getOpen(ctx: PipelineCtx, dealId: string, seen?: number): Deal {
  const deal = ctx.tables.deals.get(dealId);
  if (!isOpen(deal)) refuse("conflict", "This deal is closed. Reopen it to make changes.");
  return ctx.tables.deals.get(dealId, seen);
}

function assertCaretaker(ctx: PipelineCtx, personId: string): void {
  const person = ctx.base.person(personId);
  if (canLookAfter(person)) return;
  const message = `${person.name} cannot open deals. Pick someone else.`;
  refuse("invalid", message, { ownerId: message });
}

/** Any change to a quote makes an earlier answer about its discount worthless. */
function withdrawApproval(ctx: PipelineCtx, deal: Deal, why: string): void {
  if (deal.discountState === "waiting") ctx.links.approvals?.withdraw(refTo(deal), why);
}

export const actions = {
  addDeal: pipeline.action({
    permission: "edit",
    input: dealInput,
    run(ctx, input) {
      ctx.base.customer(input.customerId);
      assertCaretaker(ctx, input.ownerId);
      const deal = ctx.tables.deals.add({
        ...input,
        stage: "new",
        lines: [],
        discountPercent: 0,
        billing: "fixed",
        quoteNumber: "",
        taxPercent: ctx.company.taxPercent,
        discountState: "none",
        sentOn: null,
        validUntil: null,
        closedOn: null,
        lostReason: "",
        jobId: null,
        ...quoteDetails(ctx, input),
      });
      ctx.history(refTo(deal), "Added the deal");
      return { id: deal.id };
    },
  }),

  editDeal: pipeline.action({
    permission: "edit",
    input: { ...dealInput, id: id("Deal"), version: version() },
    run(ctx, { id: dealId, version: seen, ...values }) {
      const deal = getOpen(ctx, dealId);
      assertCaretaker(ctx, values.ownerId);
      ctx.base.customer(values.customerId);
      if (deal.customerId !== values.customerId) {
        if (deal.jobId) {
          const why = "This deal already has a job, so its customer cannot change.";
          refuse("conflict", `${why} Mark it as lost and add a new deal.`);
        }
        if (deal.stage === "quoted") {
          refuse(
            "conflict",
            "The quote was already sent to this customer. Change the quote first.",
          );
        }
      }
      // A yes to a discount is for one customer.
      const isMoved = deal.customerId !== values.customerId;
      if (isMoved) withdrawApproval(ctx, deal, "The deal went to another customer");
      const answer = isMoved ? "none" : deal.discountState;
      ctx.tables.deals.change(dealId, { ...values, discountState: answer }, seen);
      ctx.history(refTo(deal), "Changed the deal details");
    },
  }),

  saveQuote: pipeline.action({
    permission: "edit",
    newDraft: true,
    input: { ...quoteInput, id: id("Deal"), version: version() },
    run(ctx, { id: dealId, version: seen, ...quote }) {
      const before = getOpen(ctx, dealId);
      if (before.jobId && before.billing !== quote.billing) {
        const why = "This deal already has a job, so its billing cannot change.";
        refuse("conflict", `${why} Mark it as lost and add a new deal.`);
      }
      withdrawApproval(ctx, before, "The quote was changed");
      const deal = ctx.tables.deals.change(
        dealId,
        {
          ...quote,
          stage: "new",
          sentOn: null,
          validUntil: null,
          discountState: "none",
          taxPercent: ctx.company.taxPercent,
        },
        seen,
      );
      const total = formatMoney(totalOf(deal).totalCents, ctx.company.currency);
      const again = before.stage === "quoted" ? ". It needs to be sent again" : "";
      ctx.history(refTo(deal), `Saved the quote: ${total}${again}`);
    },
  }),

  askForDiscount: pipeline.action({
    permission: "edit",
    input: { ...which, reason: text("Why this discount?", { max: 500 }) },
    run(ctx, input) {
      const deal = getOpen(ctx, input.id);
      const { approvals } = ctx.links;
      const step = sendStepFor(ctx, deal);
      if (!approvals || (step !== "ask" && step !== "declined")) {
        return refuse("conflict", "This quote does not need approval right now.");
      }
      // The reason was written for the discount on the page.
      getOpen(ctx, input.id, input.version);
      const percent = `${formatHundredths(deal.discountPercent)}%`;
      ctx.tables.deals.change(deal.id, { discountState: "waiting" });
      ctx.history(refTo(deal), `Requested approval for ${percent} off: ${input.reason}`);
      approvals.request({
        ref: refTo(deal),
        kind: "Discount",
        title: `${percent} off ${deal.title}`,
        amountCents: discountCents(deal),
        reason: input.reason,
        sums: sumsOf(deal, ctx.company),
      });
    },
  }),

  sendQuote: pipeline.action({
    permission: "edit",
    input: { ...which, review: reviewField },
    run(ctx, input) {
      const deal = getOpen(ctx, input.id);
      const step = sendStepFor(ctx, deal);
      if (step === "write") refuse("conflict", "Add at least one line to the quote first.");
      if (step === "sent") refuse("conflict", "This quote was already sent.");
      const review = reviewOf(ctx, deal, ctx.settings.quoteTerms, ctx.settings.quoteDays);
      if (deal.version !== input.version || input.review !== review) reviewAgain("quote");
      if (step !== "ready") refuse("conflict", "This discount needs approval first.");
      withdrawApproval(ctx, deal, "An owner sent the quote");
      const quoteNumber = deal.quoteNumber || `Q-${ctx.nextNumber("quotes", 1001)}`;
      const validUntil = addDays(ctx.today, ctx.settings.quoteDays);
      ctx.tables.deals.change(
        deal.id,
        {
          stage: "quoted",
          quoteNumber,
          sentOn: ctx.today,
          validUntil,
          discountState: "none",
          ...quoteDetails(ctx, deal),
        },
        input.version,
      );
      ctx.history(
        refTo(deal),
        `Marked ${quoteNumber} as sent, valid until ${formatDay(validUntil, true)}`,
      );
    },
  }),

  winDeal: pipeline.action({
    permission: "edit",
    input: which,
    run(ctx, input) {
      const deal = getOpen(ctx, input.id, input.version);
      if (deal.stage !== "quoted") {
        const why = "This quote was not sent yet, or was changed after it was sent.";
        refuse("conflict", `${why} Send it, then mark the deal as won.`);
      }
      const jobId = deal.jobId ?? addJobFor(ctx, deal);
      ctx.tables.deals.change(
        deal.id,
        { stage: "won", closedOn: ctx.today, jobId, lostReason: "" },
        input.version,
      );
      ctx.history(refTo(deal), "Marked the deal as won");
      if (deal.jobId) ctx.base.changeJobState(jobId, "open", "Reopened with the deal");
      return { jobId };
    },
  }),

  loseDeal: pipeline.action({
    permission: "edit",
    input: { ...which, reason: text("Why was it lost?", { max: 300 }) },
    run(ctx, input) {
      const deal = getOpen(ctx, input.id, input.version);
      withdrawApproval(ctx, deal, "The deal was lost");
      ctx.tables.deals.change(deal.id, {
        stage: "lost",
        closedOn: ctx.today,
        lostReason: input.reason,
        discountState: "none",
      });
      ctx.history(refTo(deal), `Marked the deal as lost: ${input.reason}`);
    },
  }),

  reopenDeal: pipeline.action({
    permission: "edit",
    input: { ...which, reason: text("Why reopen it?", { max: 300 }) },
    run(ctx, input) {
      const deal = ctx.tables.deals.get(input.id);
      if (isOpen(deal)) refuse("conflict", "This deal is already open.");
      if (ctx.claims.holder(refTo(deal))) {
        refuse("conflict", "This deal is on an invoice. Void or delete that invoice first.");
      }
      const stage = deal.sentOn ? "quoted" : "new";
      ctx.tables.deals.change(deal.id, { stage, closedOn: null, lostReason: "" }, input.version);
      ctx.history(refTo(deal), `Reopened the deal: ${input.reason}`);
      if (deal.jobId) {
        ctx.base.changeJobState(deal.jobId, "cancelled", "Canceled because the deal was reopened");
      }
    },
  }),
};

/** The notes stay behind: the crew can read a job, but may not see deals. */
function addJobFor(ctx: PipelineCtx, deal: Deal): string {
  const { title, customerId, billing } = deal;
  return ctx.base.addJob({ title, customerId, billing, notes: "", sourceRef: refTo(deal) }).id;
}
