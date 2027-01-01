import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  flag,
  money,
  optional,
  optionalText,
  quantity,
  ref,
} from "../../core/fields.ts";

export const STATES = { waiting: "Waiting", sentBack: "Sent back", approved: "Approved" } as const;

export const entryInput = {
  jobId: ref("Job", "jobs"),
  day: day("Day", { yearsBack: 1, hint: "For overnight work, use the day it started." }),
  hours: quantity("Hours", { min: 25, max: 2400, step: 25 }),
  note: optionalText("Work done", { max: 300, hint: "Printed on the invoice." }),
};

export const time = defineSchema({
  id: "time",
  name: "Time and billing",
  summary: "Hours on jobs, approved and ready to bill.",
  order: 30,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "Log own hours", roles: ["owner", "manager", "field"] },
    approve: { label: "Approve hours and see rates", roles: ["owner", "manager"] },
  },
  settings: {
    hourlyRateCents: money("Hourly rate on invoices"),
    taxHours: flag("Add tax to hours", false, "Rules vary by state. Ask your accountant."),
  },
  tables: {
    entries: {
      ...entryInput,
      personId: ref("Who", "people"),
      /** Who typed or last changed them. That person may not approve them if someone else can. */
      enteredBy: ref("Entered by", "people"),
      state: choice("State", STATES, "waiting"),
      charge: flag("Charge the customer", true),
      /** The rate at approval or, when there was none yet, at the moment they were billed. */
      rateCents: optional(money("Hourly rate")),
      approvedBy: optional(ref("Approved by", "people")),
      /** Why they were sent back or reopened. */
      reason: optionalText("Reason", { max: 300 }),
    },
  },
});

export type TimeCtx = Ctx<typeof time>;
export type Entry = RowOf<typeof time, "entries">;
