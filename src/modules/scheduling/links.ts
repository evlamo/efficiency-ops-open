/* What Scheduling adds to screens and modules it does not own. */
import type { Lists, OfferCode } from "../../core/contract.ts";
import { formatDay } from "../../core/days.ts";
import type { Attention, RecordSummary } from "../../core/links.ts";
import { bookedFrom, jobsWithoutDate, mayRead, visitsStarting, visitsTouching } from "./queries.ts";
import { byStart, formatTimes, hoursOf, STATE_TONES } from "./rules.ts";
import { type SchedulingCtx, STATES, type scheduling, type Visit } from "./schema.ts";

export const offers: OfferCode<typeof scheduling, "scheduling"> = {
  visits: (ctx, personId, on) =>
    visitsStarting(ctx, [on], { personId })
      .filter((visit) => mayRead(ctx, visit))
      .map((visit) => ({
        jobId: visit.jobId,
        day: visit.day,
        start: visit.start,
        end: visit.end,
        hours: hoursOf(visit, ctx.company.timeZone),
      })),
};

function summarize(ctx: SchedulingCtx, visit: Visit): RecordSummary {
  return {
    ref: `scheduling/${visit.id}`,
    title: `${ctx.base.person(visit.personId).name}, ${formatDay(visit.day)}`,
    state: STATES[visit.state],
    tone: STATE_TONES[visit.state],
    day: visit.day,
  };
}

/** One line per job, so the number in the menu is the number of jobs to plan. */
const toPlan = (ctx: SchedulingCtx): Attention[] =>
  jobsWithoutDate(ctx).map(({ id, number, title }) => ({
    ref: `scheduling/new?job=${id}`,
    text: title,
    detail: `${number} is not scheduled yet`,
    tone: "info",
  }));

/** Something changed after booking, so this visit cannot go ahead as planned. */
function problemWith(ctx: SchedulingCtx, visit: Visit): Attention[] {
  const job = ctx.base.job(visit.jobId);
  const person = ctx.base.person(visit.personId);
  const { ref, title } = summarize(ctx, visit);
  const about = { ref, detail: `${title}, ${job.title}`, tone: "warn" as const };
  if (job.state !== "open") {
    const text = "This job is not open. Cancel the visit or reopen the job";
    return [{ ...about, text }];
  }
  if (person.active) return [];
  return [{ ...about, text: `${person.name} no longer has access. Move or cancel this visit` }];
}

export const lists: Lists<typeof scheduling> = {
  /** For the office. A field worker has My day. */
  attention(ctx) {
    if (!ctx.can("plan")) return [];
    const problems = bookedFrom(ctx, ctx.today).flatMap((visit) => problemWith(ctx, visit));
    return [...toPlan(ctx), ...problems];
  },

  figures(ctx) {
    const value = visitsTouching(ctx, ctx.today).filter((visit) => mayRead(ctx, visit)).length;
    return ctx.can("plan")
      ? [{ label: "Visits today", value, kind: "count", path: "scheduling" }]
      : [{ label: "Your visits today", value, kind: "count", path: "scheduling/day" }];
  },

  related(ctx, to) {
    // The list shows the day itself, so the title says what the page does not know yet.
    const summaries = (visits: Visit[], titleOf: (visit: Visit) => string) =>
      visits
        .filter((visit) => mayRead(ctx, visit))
        .map((visit) => ({ ...summarize(ctx, visit), title: titleOf(visit) }));
    const nameOf = ({ personId }: Visit) => ctx.base.person(personId).name;

    if (!("jobId" in to)) {
      const theirs = (visit: Visit) => ctx.base.job(visit.jobId).customerId === to.customerId;
      return {
        records: summaries(
          bookedFrom(ctx, ctx.today).filter(theirs),
          (visit) => `${ctx.base.job(visit.jobId).title}, ${nameOf(visit)}`,
        ),
      };
    }
    const { jobId } = to;
    const records = summaries(
      ctx.tables.visits.list({ jobId }).sort(byStart).reverse(),
      (visit) => `${nameOf(visit)}, ${formatTimes(visit)}`,
    );
    const mayBook = ctx.can("plan") && ctx.base.job(jobId).state === "open";
    if (!mayBook) return { records };
    return { records, start: { label: "Book a visit", path: `scheduling/new?job=${jobId}` } };
  },

  guide(ctx) {
    const job = ctx.base.jobs({ sourceRef: "pipeline/willow-lighting" })[0];
    if (!job || !ctx.can("plan")) return [];
    const visits = ctx.tables.visits.list({ jobId: job.id });
    return [
      {
        order: 40,
        text: "Book a visit for the job you won",
        path: `scheduling/new?job=${job.id}`,
        done: visits.some(({ state }) => state !== "cancelled"),
      },
    ];
  },

  describe(ctx, id) {
    const visit = ctx.tables.visits.find(id);
    if (!visit || !mayRead(ctx, visit)) return null;
    const { number, title } = ctx.base.job(visit.jobId);
    return { ...summarize(ctx, visit), fullTitle: `Visit for ${number} ${title}` };
  },
};
