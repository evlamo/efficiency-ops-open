import type { Customer, Person } from "../../core/contract.ts";
import { id } from "../../core/fields.ts";
import { reviewOf, senderOf } from "../../core/sender.ts";
import { sendStep, totalOf } from "./rules.ts";
import { type Deal, type PipelineCtx, pipeline } from "./schema.ts";

/** Only someone who can open deals can look after one. */
export function canLookAfter({ role, active }: Pick<Person, "role" | "active">): boolean {
  const roles: readonly string[] = pipeline.permissions.see.roles;
  return active && roles.includes(role);
}

export function sendStepFor(ctx: PipelineCtx, deal: Deal) {
  return sendStep(deal, {
    discountLimit: ctx.settings.discountLimit,
    mayGiveAny: ctx.can("bigDiscounts"),
    approvalsOn: ctx.links.approvals !== undefined,
  });
}

/** What sending would write on the quote if it happened now. */
export function quoteDetails(ctx: PipelineCtx, deal: Pick<Deal, "customerId" | "title">) {
  const { company, settings } = ctx;
  return {
    ...senderOf(company),
    taxName: company.taxName,
    terms: settings.quoteTerms,
    ...recipient(deal.title, ctx.base.customer(deal.customerId)),
  };
}

export function recipient(quoteTitle: string, { name, contact, address }: Customer) {
  return { quoteTitle, toName: name, toContact: contact, toAddress: address };
}

/** A quote that is not sent, or was changed since, shows the company details of today. */
export const shownDeal = (ctx: PipelineCtx, deal: Deal): Deal =>
  deal.stage === "new" || !deal.sentOn ? { ...deal, ...quoteDetails(ctx, deal) } : deal;

export const queries = {
  /** Everyone who can look after a deal, for the form. */
  caretakers: pipeline.query({
    permission: "see",
    input: {},
    run: (ctx) =>
      ctx.base
        .people()
        .filter(canLookAfter)
        .map(({ id: personId, name }) => ({ id: personId, name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
  }),

  board: pipeline.query({
    permission: "see",
    input: {},
    run(ctx) {
      const customers = new Map(ctx.base.customers().map(({ id: key, name }) => [key, name]));
      const people = new Map(ctx.base.people().map(({ id: key, name }) => [key, name]));
      return ctx.tables.deals
        .list()
        .reverse()
        .map((deal) => shownDeal(ctx, deal))
        .map((deal) => ({
          id: deal.id,
          title: deal.title,
          stage: deal.stage,
          customerName: customers.get(deal.customerId) ?? "",
          ownerName: people.get(deal.ownerId) ?? "",
          quoteNumber: deal.quoteNumber,
          quoteTitle: deal.quoteTitle,
          toName: deal.toName,
          totalCents: totalOf(deal).totalCents,
          currency: deal.currency,
          discountState: deal.discountState,
          validUntil: deal.validUntil,
          sentOn: deal.sentOn,
          closedOn: deal.closedOn,
        }));
    },
  }),

  deal: pipeline.query({
    permission: "see",
    input: { id: id("Deal") },
    run(ctx, input) {
      const deal = shownDeal(ctx, ctx.tables.deals.get(input.id));
      return {
        deal,
        review: reviewOf(ctx, deal, ctx.settings.quoteTerms, ctx.settings.quoteDays),
        customer: ctx.base.customer(deal.customerId),
        ownerName: ctx.base.person(deal.ownerId).name,
        sendStep: sendStepFor(ctx, deal),
        discountLimit: ctx.settings.discountLimit,
        quoteDays: ctx.settings.quoteDays,
        /** What the other modules know about the job this deal became. */
        related:
          deal.stage === "won" && deal.jobId
            ? ctx.collect.related({ jobId: deal.jobId, customerId: deal.customerId })
            : [],
      };
    },
  }),
};
