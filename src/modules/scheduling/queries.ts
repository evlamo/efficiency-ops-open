import type { Job } from "../../core/contract.ts";
import { addDays, type Day, weekStart } from "../../core/days.ts";
import { day, id, ref } from "../../core/fields.ts";
import { byStart, touchesDay } from "./rules.ts";
import { type SchedulingCtx, scheduling, type Visit } from "./schema.ts";

/** The office sees every visit. A field worker sees their own. */
export function mayRead(ctx: SchedulingCtx, visit: Visit): boolean {
  return ctx.can("plan") || visit.personId === ctx.person.id;
}

/** Someone else's visit looks to a field worker like it is not there. */
export function getVisit(ctx: SchedulingCtx, visitId: string): Visit {
  const visit = ctx.tables.visits.find(visitId);
  return ctx.tables.visits.get(visit && mayRead(ctx, visit) ? visitId : "");
}

/** Visits that start on one of these days and take up time: booked or finished, earliest first. */
export function visitsStarting(
  ctx: SchedulingCtx,
  days: readonly Day[],
  where: Partial<Visit> = {},
): Visit[] {
  return days
    .flatMap((start) => ctx.tables.visits.list({ ...where, day: start }))
    .filter(({ state }) => state !== "cancelled")
    .sort(byStart);
}

/** The same, for one day and the night that runs into it. */
export function visitsTouching(ctx: SchedulingCtx, on: Day, where: Partial<Visit> = {}): Visit[] {
  return visitsStarting(ctx, [addDays(on, -1), on], where).filter((visit) =>
    touchesDay(visit, on, ctx.company.timeZone),
  );
}

/** Booked visits from this day on, earliest first. */
export function bookedFrom(ctx: SchedulingCtx, from: Day, where: Partial<Visit> = {}): Visit[] {
  return ctx.tables.visits
    .list({ ...where, state: "booked" })
    .filter((visit) => visit.day >= from)
    .sort(byStart);
}

/** Open jobs that nobody is booked on and nobody has been to, oldest first. */
export function jobsWithoutDate(ctx: SchedulingCtx): Job[] {
  const visits = ctx.tables.visits.list().filter(({ state }) => state !== "cancelled");
  const planned = new Set(visits.map(({ jobId }) => jobId));
  return ctx.base.jobs({ state: "open" }).filter((job) => !planned.has(job.id));
}

/** A visit with what the worker needs on the way. Customer notes are for the office, so not here. */
function present(ctx: SchedulingCtx, visit: Visit) {
  const { number, title, state, notes, customerId } = ctx.base.job(visit.jobId);
  const { name, contact, phone, address } = ctx.base.customer(customerId);
  return {
    ...visit,
    personName: ctx.base.person(visit.personId).name,
    job: { number, title, state, notes },
    customer: { name, contact, phone, address },
  };
}

export const queries = {
  week: scheduling.query({
    permission: "plan",
    input: { of: day("Week of") },
    run(ctx, input) {
      const monday = weekStart(input.of);
      const restOfWeek = [1, 2, 3, 4, 5, 6].map((count) => addDays(monday, count));
      const visits = [...visitsTouching(ctx, monday), ...visitsStarting(ctx, restOfWeek)];
      const busy = new Set(visits.map(({ personId }) => personId));
      const people = ctx.base
        .people()
        .filter((person) => (person.active && person.role === "field") || busy.has(person.id))
        .map(({ id: personId, name }) => ({ id: personId, name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return { monday, people, visits: visits.map((visit) => present(ctx, visit)) };
    },
  }),

  waiting: scheduling.query({
    permission: "plan",
    input: {},
    run: (ctx) =>
      jobsWithoutDate(ctx).map(({ id: jobId, number, title, customerId }) => ({
        id: jobId,
        number,
        title,
        customerName: ctx.base.customer(customerId).name,
      })),
  }),

  myDay: scheduling.query({
    permission: "see",
    input: { day: day("Day") },
    run(ctx, input) {
      const mine = { personId: ctx.person.id };
      const next = bookedFrom(ctx, addDays(input.day, 1), mine)[0];
      return {
        visits: visitsTouching(ctx, input.day, mine).map((visit) => present(ctx, visit)),
        next: next ? present(ctx, next) : null,
      };
    },
  }),

  visit: scheduling.query({
    permission: "see",
    input: { id: id("Visit") },
    run: (ctx, input) => present(ctx, getVisit(ctx, input.id)),
  }),

  personDay: scheduling.query({
    permission: "plan",
    input: { personId: ref("Who", "people"), day: day("Day") },
    run: (ctx, { personId, day: on }) =>
      visitsTouching(ctx, on, { personId }).map((visit) => present(ctx, visit)),
  }),
};
