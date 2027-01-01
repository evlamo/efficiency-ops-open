import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import { choice, day, optionalText, ref, time } from "../../core/fields.ts";

export const STATES = { booked: "Booked", finished: "Finished", cancelled: "Canceled" } as const;

/** What can still change after booking. The job cannot: cancel and book again instead. */
export const planInput = {
  personId: ref("Who", "people"),
  day: day("Day", { yearsAhead: 2 }),
  start: time("Start"),
  end: time("End"),
  note: optionalText("Visit note", { max: 300, hint: "For example, a gate code." }),
};

export const visitInput = { jobId: ref("Job", "jobs"), ...planInput };

export const scheduling = defineSchema({
  id: "scheduling",
  name: "Scheduling",
  summary: "Who works where, and when.",
  order: 20,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "See visits", roles: ["owner", "manager", "field"] },
    plan: { label: "Book and move visits", roles: ["owner", "manager"] },
  },
  settings: {},
  tables: {
    visits: {
      ...visitInput,
      state: choice("State", STATES, "booked"),
      /** Why it was last cancelled or reopened. */
      reason: optionalText("Reason", { max: 300 }),
    },
  },
});

export type SchedulingCtx = Ctx<typeof scheduling>;
export type Visit = RowOf<typeof scheduling, "visits">;
