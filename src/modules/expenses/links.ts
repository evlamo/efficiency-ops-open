/* What Expenses adds to screens and modules it does not own. */
import type { Listeners, Lists } from "../../core/contract.ts";
import { dayOf, daysBetween } from "../../core/days.ts";
import type { Attention, RecordSummary, RelatedTo } from "../../core/links.ts";
import { formatMoney } from "../../core/money.ts";
import { factsOf, saveDecision } from "./actions.ts";
import { decideBlock, findVisible, isBilled, owedByPerson, visibleCosts } from "./queries.ts";
import { refTo, STATE_TONES } from "./rules.ts";
import { type Cost, type ExpensesCtx, expenses, STATES } from "./schema.ts";

const PAY_BACK = "expenses/payback";
const SHOW_DECLINED_DAYS = 7;

/** Shown on job pages, which field workers read too, so only the office gets the amount. */
function summarize(ctx: ExpensesCtx, cost: Cost): RecordSummary {
  const summary = {
    ref: refTo(cost),
    title: cost.title,
    state: STATES[cost.state],
    tone: STATE_TONES[cost.state],
    day: cost.day,
  };
  return ctx.can("office") ? { ...summary, amountCents: cost.amountCents } : summary;
}

/** A declined cost never changes again, so its last change is the day of the answer. */
function wasJustDeclined(ctx: ExpensesCtx, cost: Cost): boolean {
  const declinedOn = dayOf(new Date(cost.updatedAt), ctx.company.timeZone);
  return daysBetween(declinedOn, ctx.today) <= SHOW_DECLINED_DAYS;
}

function declinedOwn(ctx: ExpensesCtx): Attention[] {
  return ctx.tables.costs
    .list({ personId: ctx.person.id, state: "declined" })
    .filter((cost) => wasJustDeclined(ctx, cost))
    .map((cost) => ({
      ref: refTo(cost),
      text: `${cost.title} was declined`,
      detail: cost.answer,
      tone: "bad",
    }));
}

function toDecide(ctx: ExpensesCtx): Attention[] {
  return ctx.tables.costs
    .list({ state: "waiting" })
    .filter((cost) => decideBlock(ctx, cost) === null)
    .map((cost) => ({
      ref: refTo(cost),
      text: `${cost.title}, ${formatMoney(cost.amountCents, ctx.company.currency)}`,
      detail: `Requested by ${ctx.base.person(cost.personId).name}`,
      tone: "warn",
    }));
}

function toPayBack(ctx: ExpensesCtx): Attention[] {
  return owedByPerson(ctx)
    .filter(({ mayPay }) => mayPay)
    .map(({ name, costs, totalCents }) => {
      const count = costs.length === 1 ? "1 expense" : `${costs.length} expenses`;
      return {
        ref: PAY_BACK,
        text: `Reimburse ${name}`,
        detail: `${formatMoney(totalCents, ctx.company.currency)} for ${count}`,
        tone: "info",
      };
    });
}

/** Approved costs a customer pays for, billed or not. For the office only. */
function chargedTo(ctx: ExpensesCtx, customerId: string): Cost[] {
  if (!ctx.can("office")) return [];
  const jobIds = new Set(ctx.base.jobs({ customerId }).map((job) => job.id));
  return ctx.tables.costs
    .list({ state: "approved", charge: true })
    .filter(({ jobId }) => jobId !== null && jobIds.has(jobId));
}

function relatedCosts(ctx: ExpensesCtx, to: RelatedTo): Cost[] {
  if ("jobId" in to) return visibleCosts(ctx, { jobId: to.jobId });
  return chargedTo(ctx, to.customerId).filter((cost) => !isBilled(ctx, cost));
}

export const lists: Lists<typeof expenses> = {
  currencyAmounts: (ctx) =>
    ctx.tables.costs
      .list()
      .map(({ id, amountCents }) => ({ kind: "Expenses", id, cents: amountCents })),
  attention(ctx) {
    const own = declinedOwn(ctx);
    return ctx.can("office") ? [...own, ...toDecide(ctx), ...toPayBack(ctx)] : own;
  },

  figures(ctx) {
    // What the office has to pay back is already in the list of Today, with the amounts.
    if (ctx.can("office")) return [];
    const value = visibleCosts(ctx, { state: "waiting" }).length;
    return [{ label: "Your expenses waiting", value, kind: "count", path: "expenses" }];
  },

  related(ctx, to) {
    const records = relatedCosts(ctx, to).map((cost) => summarize(ctx, cost));
    if (!("jobId" in to) || ctx.base.job(to.jobId).state === "cancelled") return { records };
    return { records, start: { label: "New expense", path: `expenses/new?job=${to.jobId}` } };
  },

  /** On top of a fixed price too, because only the office can charge a cost on such a job. */
  billable: (ctx, customerId) =>
    chargedTo(ctx, customerId).map((cost) => ({
      ref: refTo(cost),
      jobId: cost.jobId,
      description: cost.title,
      quantity: 100,
      unitCents: cost.amountCents,
      taxable: ctx.settings.taxCosts,
      coveredByQuote: false,
    })),

  describe(ctx, id) {
    const cost = findVisible(ctx, id);
    return cost ? summarize(ctx, cost) : null;
  },
};

/** The cost behind a ref, while it still waits for an answer. */
function waitingCost(ctx: ExpensesCtx, ref: string): Cost | undefined {
  const [moduleId, id = ""] = ref.split("/");
  const cost = moduleId === expenses.id ? ctx.tables.costs.find(id) : undefined;
  return cost?.state === "waiting" ? cost : undefined;
}

export const on: Listeners<typeof expenses> = {
  "approval.decided"(ctx, { ref, approved, reason, decidedBy }) {
    const cost = waitingCost(ctx, ref);
    if (cost) saveDecision(ctx, cost, { approved, answer: reason, decidedBy });
  },

  /** Someone else would pay than on the page of whoever decides, so an older yes no longer fits. */
  "job.changed"(ctx, { id: jobId, what }) {
    for (const cost of ctx.tables.costs.list({ jobId, state: "waiting" })) {
      ctx.tables.costs.change(cost.id, {});
      ctx.history(refTo(cost), what);
      ctx.links.approvals?.renew(refTo(cost), factsOf(ctx, cost));
    }
  },

  /** While Approvals was off, costs may have been changed, decided or cancelled here. Catch up. */
  "module.on"(ctx) {
    const { approvals } = ctx.links;
    for (const ref of approvals?.waitingFor(expenses.id) ?? []) {
      const cost = waitingCost(ctx, ref);
      if (cost) approvals?.renew(ref, factsOf(ctx, cost));
      else approvals?.withdraw(ref, "No longer needed");
    }
  },
};
