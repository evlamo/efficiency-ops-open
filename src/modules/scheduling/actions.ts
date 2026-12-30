import { addDays, formatDay } from "../../core/days.ts";
import { type Infer, id, text, version } from "../../core/fields.ts";
import { refuse } from "../../core/refusal.ts";
import { getVisit, visitsStarting } from "./queries.ts";
import {
  CLOSED,
  formatSlot,
  formatTimes,
  JOB_CANCELLED,
  overlaps,
  slotProblems,
  spanOf,
} from "./rules.ts";
import { planInput, type SchedulingCtx, scheduling, type Visit, visitInput } from "./schema.ts";

const seenVisit = { id: id("Visit"), version: version() };

/** On the visit and on its job, so the job page tells the whole story. */
function record(ctx: SchedulingCtx, visit: Visit, what: string): void {
  ctx.history(`scheduling/${visit.id}`, what);
  ctx.history(`jobs/${visit.jobId}`, what);
}

function describeVisit(ctx: SchedulingCtx, visit: Visit): string {
  return `${ctx.base.person(visit.personId).name}, ${formatSlot(visit, ctx.today)}`;
}

function getBooked(ctx: SchedulingCtx, visitId: string): Visit {
  const visit = getVisit(ctx, visitId);
  if (visit.state !== "booked") refuse("conflict", CLOSED[visit.state]);
  return visit;
}

function assertJobOpen(ctx: SchedulingCtx, jobId: string): void {
  if (ctx.base.job(jobId).state !== "open") {
    refuse("conflict", "This job is not open. Reopen it before booking a visit.");
  }
}

/** Refuses a plan that cannot happen. A visit that is being moved is not in its own way. */
function assertPossible(ctx: SchedulingCtx, plan: Infer<typeof planInput>, movingId?: string) {
  const { timeZone } = ctx.company;
  const person = ctx.base.person(plan.personId);
  const problems = slotProblems(plan, { today: ctx.today, timeZone });
  if (!person.active) {
    problems.personId = "This person no longer has access. Pick someone else.";
  }
  if (Object.keys(problems).length > 0) {
    refuse("invalid", "Some fields need another look.", problems);
  }

  // No visit is longer than 16 hours, so nothing that starts further away can reach this one.
  const days = [-1, 0, 1].map((count) => addDays(plan.day, count));
  const wanted = spanOf(plan, timeZone);
  const inTheWay = visitsStarting(ctx, days, { personId: person.id }).find(
    (visit) => visit.id !== movingId && overlaps(wanted, spanOf(visit, timeZone)),
  );
  if (!inTheWay) return;
  const { number, title } = ctx.base.job(inTheWay.jobId);
  const when = `from ${formatTimes(inTheWay)} on ${formatDay(inTheWay.day)}`;
  refuse(
    "conflict",
    `${person.name} is already booked ${when} (${number} ${title}). Pick another time or person.`,
  );
}

export const actions = {
  book: scheduling.action({
    permission: "plan",
    input: visitInput,
    run(ctx, input) {
      assertJobOpen(ctx, input.jobId);
      assertPossible(ctx, input);
      const visit = ctx.tables.visits.add({ ...input, state: "booked", reason: "" });
      const { name } = ctx.base.person(visit.personId);
      record(ctx, visit, `Booked ${name} for ${formatSlot(visit, ctx.today)}`);
      return { id: visit.id };
    },
  }),

  move: scheduling.action({
    permission: "plan",
    input: { ...planInput, ...seenVisit },
    run(ctx, { id: visitId, version: seen, ...plan }) {
      const before = getBooked(ctx, visitId);
      assertJobOpen(ctx, before.jobId);
      assertPossible(ctx, plan, visitId);
      const after = ctx.tables.visits.change(visitId, plan, seen);
      const [from, to] = [describeVisit(ctx, before), describeVisit(ctx, after)];
      record(
        ctx,
        after,
        from === to ? `Changed the note for ${to}` : `Moved from ${from} to ${to}`,
      );
    },
  }),

  cancel: scheduling.action({
    permission: "plan",
    input: { ...seenVisit, reason: text("Why cancel it?", { max: 300 }) },
    run(ctx, { id: visitId, version: seen, reason }) {
      getBooked(ctx, visitId);
      const visit = ctx.tables.visits.change(visitId, { state: "cancelled", reason }, seen);
      record(ctx, visit, `Canceled a visit (${describeVisit(ctx, visit)}): ${reason}`);
    },
  }),

  finish: scheduling.action({
    permission: "see",
    input: seenVisit,
    run(ctx, { id: visitId, version: seen }) {
      const { day, jobId } = getBooked(ctx, visitId);
      if (ctx.base.job(jobId).state === "cancelled") refuse("conflict", JOB_CANCELLED);
      if (day > ctx.today) {
        refuse("conflict", `This visit is on ${formatDay(day)}. Move it to today first.`);
      }
      const visit = ctx.tables.visits.change(visitId, { state: "finished" }, seen);
      record(ctx, visit, `Finished a visit (${describeVisit(ctx, visit)})`);
    },
  }),

  /** Needs no clash check, because a finished visit kept its time. */
  reopen: scheduling.action({
    permission: "plan",
    input: { ...seenVisit, reason: text("Why reopen it?", { max: 300 }) },
    run(ctx, { id: visitId, version: seen, reason }) {
      const { state, jobId } = getVisit(ctx, visitId);
      if (state !== "finished") refuse("conflict", "Only a finished visit can be reopened.");
      assertJobOpen(ctx, jobId);
      const visit = ctx.tables.visits.change(visitId, { state: "booked", reason }, seen);
      record(ctx, visit, `Reopened a visit (${describeVisit(ctx, visit)}): ${reason}`);
    },
  }),
};
