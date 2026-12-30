import type { Person } from "../../core/contract.ts";
import { id } from "../../core/fields.ts";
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
        .map((deal) => ({
          id: deal.id,
          title: deal.title,
          stage: deal.stage,
          customerName: customers.get(deal.customerId) ?? "",
          ownerName: people.get(deal.ownerId) ?? "",
          quoteNumber: deal.quoteNumber,
          totalCents: totalOf(deal).totalCents,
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
      const deal = ctx.tables.deals.get(input.id);
      return {
        deal,
        customer: ctx.base.customer(deal.customerId),
        ownerName: ctx.base.person(deal.ownerId).name,
        sendStep: sendStepFor(ctx, deal),
        discountLimit: ctx.settings.discountLimit,
        terms: ctx.settings.quoteTerms,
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
