import type { Job } from "../../core/contract.ts";
import { someoneElseCanDecide } from "../../core/deciding.ts";
import { id } from "../../core/fields.ts";
import { sum } from "../../core/money.ts";
import {
  type Actor,
  isOwed,
  jobProblems,
  type No,
  refTo,
  whyNotCancel,
  whyNotDecide,
  whyNotUndoPayBack,
} from "./rules.ts";
import { type Cost, chargeInput, type ExpensesCtx, expenses } from "./schema.ts";

export const isBilled = (ctx: ExpensesCtx, cost: Pick<Cost, "id">): boolean =>
  ctx.claims.holder(refTo(cost)) !== null;

/** True while Approvals is on and holds an open request for this cost. */
const isInApprovals = (ctx: ExpensesCtx, cost: Cost): boolean =>
  ctx.links.approvals?.waitingFor(expenses.id).includes(refTo(cost)) ?? false;

export function actorIn(ctx: ExpensesCtx): Actor {
  const { roles } = expenses.permissions.office;
  const personId = ctx.person.id;
  return { personId, isAlone: !someoneElseCanDecide(ctx.base.people(), roles, personId) };
}

/** A cost handed in while Approvals was off is decided here, within the limits Approvals sets. */
function overLimit(ctx: ExpensesCtx, cost: Cost): No | null {
  const { personId: askedBy, amountCents } = cost;
  const why = ctx.links.approvals?.whyNotDecide({ ref: refTo(cost), askedBy, amountCents });
  return why ? { kind: "forbidden", message: why } : null;
}

export const decideBlock = (ctx: ExpensesCtx, cost: Cost): No | null =>
  whyNotDecide(cost, actorIn(ctx), isInApprovals(ctx, cost)) ?? overLimit(ctx, cost);

/** The office sees every cost. Everyone else sees their own. Newest first. */
export function visibleCosts(ctx: ExpensesCtx, where: Partial<Cost> = {}): Cost[] {
  const own = ctx.can("office") ? {} : { personId: ctx.person.id };
  return ctx.tables.costs.list({ ...where, ...own }).reverse();
}

export function findVisible(ctx: ExpensesCtx, costId: string): Cost | undefined {
  const cost = ctx.tables.costs.find(costId);
  return ctx.can("office") || cost?.personId === ctx.person.id ? cost : undefined;
}

/** Someone else's cost is refused in the same words as one that is not there. */
export const getVisible = (ctx: ExpensesCtx, costId: string): Cost =>
  ctx.tables.costs.get(findVisible(ctx, costId)?.id ?? "");

/** What the company owes each person, longest waiting first. */
export function owedByPerson(ctx: ExpensesCtx) {
  const owed = ctx.tables.costs.list({ state: "approved" }).filter(isOwed);
  const actor = actorIn(ctx);
  return [...Map.groupBy(owed, ({ personId }) => personId)].map(([personId, costs]) => ({
    personId,
    name: ctx.base.person(personId).name,
    costs,
    totalCents: sum(costs.map(({ amountCents }) => amountCents)),
    isMine: personId === actor.personId,
    mayPay: personId !== actor.personId || actor.isAlone,
  }));
}

/** Gives a function that adds names to a cost and leaves the photo out. */
function presenter(ctx: ExpensesCtx) {
  const names = new Map(ctx.base.people().map((person) => [person.id, person.name]));
  const jobs = new Map(ctx.base.jobs().map((job) => [job.id, job]));
  const nameOf = (job: Job | undefined) => (job ? `${job.number} ${job.title}` : "");
  return ({ photoId, ...cost }: Cost) => ({
    ...cost,
    hasReceipt: photoId !== null,
    personName: names.get(cost.personId) ?? "",
    decidedByName: names.get(cost.decidedBy ?? "") ?? "",
    paidBackByName: names.get(cost.paidBackBy ?? "") ?? "",
    jobName: nameOf(jobs.get(cost.jobId ?? "")),
    onTopOfPrice: cost.charge && jobs.get(cost.jobId ?? "")?.billing === "fixed",
    isBilled: isBilled(ctx, cost),
  });
}

export const queries = {
  /** Own costs, and the limit that the form shows under the amount. */
  mine: expenses.query({
    permission: "see",
    ownMoney: true,
    input: {},
    run: (ctx) => ({
      costs: ctx.tables.costs.list({ personId: ctx.person.id }).reverse().map(presenter(ctx)),
      limitCents: ctx.settings.limitCents,
    }),
  }),

  /** Whether this person can have a new cost on this job billed. The form asks only then. */
  mayCharge: expenses.query({
    permission: "see",
    input: { jobId: chargeInput.jobId },
    run(ctx, { jobId }) {
      const job = jobId ? ctx.base.job(jobId) : null;
      const choice = { job, charge: true, isNewJob: true, isOffice: ctx.can("office") };
      return Object.keys(jobProblems(choice)).length === 0;
    },
  }),

  all: expenses.query({
    permission: "office",
    input: {},
    run: (ctx) => visibleCosts(ctx).map(presenter(ctx)),
  }),

  toPayBack: expenses.query({
    permission: "office",
    input: {},
    run(ctx) {
      const present = presenter(ctx);
      return owedByPerson(ctx).map((person) => ({ ...person, costs: person.costs.map(present) }));
    },
  }),

  cost: expenses.query({
    permission: "see",
    ownMoney: true,
    input: { id: id("Cost") },
    run(ctx, input) {
      const cost = getVisible(ctx, input.id);
      const holder = ctx.claims.holder(refTo(cost));
      const actor = actorIn(ctx);
      const isOffice = ctx.can("office");
      const undoBlock = isOffice && cost.paidBackOn ? whyNotUndoPayBack(cost, actor) : null;
      return {
        cost: presenter(ctx)(cost),
        receipt: cost.photoId ? ctx.tables.photos.get(cost.photoId).photo : "",
        requestIn: isInApprovals(ctx, cost),
        whyNotDecide: decideBlock(ctx, cost)?.message ?? null,
        whyNotCancel: whyNotCancel(cost, isOffice, holder !== null)?.message ?? null,
        whyNotUndoPayBack: undoBlock?.message ?? null,
        /** True when nobody else could handle this person's own cost. */
        isAlone: cost.personId === actor.personId && actor.isAlone,
        /** Null when it is not billed, when Invoices is off, and for field workers. */
        invoice: holder ? ctx.collect.describe(holder) : null,
      };
    },
  }),
};
