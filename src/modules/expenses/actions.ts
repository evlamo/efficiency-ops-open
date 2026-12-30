import { DECIDED_ALONE } from "../../core/deciding.ts";
import { flag, id, list, optionalText, text, version } from "../../core/fields.ts";
import { formatMoney } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import { actorIn, decideBlock, getVisible, isBilled } from "./queries.ts";
import {
  jobProblems,
  type No,
  PAID_ALONE,
  refTo,
  whyNotCancel,
  whyNotChange,
  whyNotPayBack,
  whyNotUndoPayBack,
} from "./rules.ts";
import { type Cost, chargeInput, costInput, type ExpensesCtx, expenses } from "./schema.ts";

function refuseFields(problems: Record<string, string>): void {
  if (Object.keys(problems).length === 0) return;
  refuse("invalid", "Some fields need another look.", problems);
}

function stopIf(whyNot: No | null): void {
  if (whyNot) refuse(whyNot.kind, whyNot.message);
}

const amountOf = (ctx: ExpensesCtx, cost: Cost) =>
  formatMoney(cost.amountCents, ctx.company.currency);

/** Only gets this far for someone's own cost when nobody else is in the office. */
const paidAlone = (ctx: ExpensesCtx, cost: Cost) =>
  cost.personId === ctx.person.id ? `. ${PAID_ALONE}` : "";

const jobOf = (ctx: ExpensesCtx, jobId: string | null) => (jobId ? ctx.base.job(jobId) : null);

function describeJob(ctx: ExpensesCtx, jobId: string | null): string {
  const job = jobOf(ctx, jobId);
  return job ? `For ${job.number} ${job.title}` : "Not for a job";
}

/** What a yes is for. It names the job and who pays, so a change of either is seen. */
export function factsOf(ctx: ExpensesCtx, cost: Cost) {
  const job = jobOf(ctx, cost.jobId);
  const payer = job && cost.charge ? ctx.base.customer(job.customerId).name : "";
  const on = describeJob(ctx, cost.jobId);
  return {
    title: cost.title,
    amountCents: cost.amountCents,
    reason: payer ? `${on}. Charged to ${payer}` : on,
  };
}

/** Asks Approvals. Without it the cost waits here, for an owner or office manager. */
function askForApproval(ctx: ExpensesCtx, cost: Cost): void {
  const { approvals } = ctx.links;
  if (!approvals) {
    ctx.history(refTo(cost), "Above the limit, so an owner or office manager has to approve it");
    return;
  }
  ctx.history(refTo(cost), "Above the limit, so it was sent to Approvals");
  approvals.request({ ref: refTo(cost), kind: "Expense", ...factsOf(ctx, cost) });
}

/** Saves a yes or no, whether it was given here or in Approvals. */
export function saveDecision(
  ctx: ExpensesCtx,
  cost: Cost,
  decision: { approved: boolean; answer: string; decidedBy: string },
): void {
  const { approved, answer, decidedBy } = decision;
  const state = approved ? "approved" : "declined";
  ctx.tables.costs.change(cost.id, { state, answer, decidedBy });
  const verb = approved ? "Approved" : "Declined";
  const alone = decidedBy === cost.personId ? `. ${DECIDED_ALONE}` : "";
  ctx.history(refTo(cost), `${answer ? `${verb}: ${answer}` : verb}${alone}`);
}

export const actions = {
  add: expenses.action({
    permission: "see",
    input: costInput,
    run(ctx, { receipt, ...input }) {
      const isOffice = ctx.can("office");
      const job = jobOf(ctx, input.jobId);
      const problems = jobProblems({ job, charge: input.charge, isNewJob: true, isOffice });
      if (input.day > ctx.today) {
        problems.day = "Pick the date on the receipt. It cannot be in the future.";
      }
      refuseFields(problems);

      const needsApproval = input.amountCents > ctx.settings.limitCents;
      const cost = ctx.tables.costs.add({
        ...input,
        personId: ctx.person.id,
        photoId: receipt ? ctx.tables.photos.add({ photo: receipt }).id : null,
        state: needsApproval ? "waiting" : "approved",
        decidedBy: null,
        answer: "",
        paidBackOn: null,
        paidBackBy: null,
      });
      ctx.history(refTo(cost), `Submitted: ${cost.title}, ${amountOf(ctx, cost)}`);
      if (needsApproval) askForApproval(ctx, cost);
      else ctx.history(refTo(cost), "Within the limit, so no approval was needed");
      return { id: cost.id };
    },
  }),

  /** For costs Approvals does not hold, because it is off or was off when they came in. */
  decide: expenses.action({
    permission: "office",
    input: {
      id: id("Cost"),
      version: version(),
      approve: flag("Approve"),
      answer: optionalText("Note", { max: 500 }),
    },
    run(ctx, { id: costId, version: seen, approve, answer }) {
      stopIf(decideBlock(ctx, ctx.tables.costs.get(costId)));
      const cost = ctx.tables.costs.get(costId, seen);
      if (!approve && !answer)
        refuseFields({ answer: "Give a reason, so they know what to change." });
      saveDecision(ctx, cost, { approved: approve, answer, decidedBy: ctx.person.id });
    },
  }),

  cancel: expenses.action({
    permission: "see",
    input: { id: id("Cost"), version: version(), reason: text("Why cancel it?", { max: 300 }) },
    run(ctx, input) {
      const cost = getVisible(ctx, input.id);
      stopIf(whyNotCancel(cost, ctx.can("office"), isBilled(ctx, cost)));
      const canceled = { state: "cancelled", answer: input.reason } as const;
      ctx.tables.costs.change(cost.id, canceled, input.version);
      ctx.history(refTo(cost), `Canceled: ${input.reason}`);
      ctx.links.approvals?.withdraw(refTo(cost), "The expense was canceled");
    },
  }),

  setCharge: expenses.action({
    permission: "office",
    input: { ...chargeInput, id: id("Cost"), version: version() },
    run(ctx, { id: costId, version: seen, jobId, charge }) {
      const cost = ctx.tables.costs.get(costId);
      stopIf(whyNotChange(cost, isBilled(ctx, cost)));
      const isNewJob = jobId !== cost.jobId;
      refuseFields(jobProblems({ job: jobOf(ctx, jobId), charge, isNewJob, isOffice: true }));
      const changed = ctx.tables.costs.change(costId, { jobId, charge }, seen);
      const who = charge ? "Charged to the customer" : "Not charged to a customer";
      ctx.history(refTo(cost), `${describeJob(ctx, jobId)}. ${who}`);
      // A yes is for one job and one payer. The request goes on with the new ones.
      ctx.links.approvals?.renew(refTo(cost), factsOf(ctx, changed));
    },
  }),

  /** All of them or none. */
  payBack: expenses.action({
    permission: "office",
    input: { costs: list("Costs", { id: id("Cost"), version: version() }, { min: 1 }) },
    run(ctx, input) {
      const paidBack = { paidBackOn: ctx.today, paidBackBy: ctx.person.id };
      for (const { id: costId, version: seen } of input.costs) {
        const cost = ctx.tables.costs.get(costId);
        stopIf(whyNotPayBack(cost, actorIn(ctx)));
        ctx.tables.costs.change(costId, paidBack, seen);
        ctx.history(refTo(cost), `Reimbursed ${amountOf(ctx, cost)}${paidAlone(ctx, cost)}`);
      }
    },
  }),

  undoPayBack: expenses.action({
    permission: "office",
    input: { id: id("Cost"), version: version(), reason: text("What went wrong?", { max: 300 }) },
    run(ctx, input) {
      const cost = ctx.tables.costs.get(input.id);
      stopIf(whyNotUndoPayBack(cost, actorIn(ctx)));
      ctx.tables.costs.change(cost.id, { paidBackOn: null, paidBackBy: null }, input.version);
      ctx.history(refTo(cost), `Undid the reimbursement: ${input.reason}${paidAlone(ctx, cost)}`);
    },
  }),
};
