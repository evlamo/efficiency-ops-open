import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  flag,
  longText,
  money,
  optional,
  optionalText,
  text,
  whole,
} from "../../core/fields.ts";

export const KINDS = {
  software: "Software",
  insurance: "Insurance",
  lease: "Rent or lease",
  service: "Service",
  other: "Other",
} as const;

export const STATES = { active: "Active", cancelled: "Canceled" } as const;

export const contractInput = {
  name: text("What is it?", { max: 120 }),
  kind: choice("Type", KINDS, "software"),
  costCents: money("Cost per term"),
  termMonths: whole("Months per term", {
    initial: 12,
    min: 1,
    max: 120,
    hint: "1 for monthly, 12 for yearly.",
  }),
  renewsOn: day("Renews or ends on", { yearsAhead: 30 }),
  noticeDays: whole("Days of notice to cancel", { max: 365 }),
  autoRenews: flag("Renews automatically", true),
  howToCancel: longText("How to cancel", {
    max: 600,
    hint: "Where to log in or who to call. No passwords here.",
  }),
};

export const cancelInput = {
  endsOn: day("Ends on", { yearsAhead: 30 }),
  reason: text("Why cancel it?", { max: 300 }),
};

export const undoInput = { reason: text("Why undo it?", { max: 300 }) };

export const renewals = defineSchema({
  id: "renewals",
  name: "Renewals",
  summary: "Subscriptions and contracts, with the last day to cancel.",
  order: 80,
  uses: [],
  permissions: {
    see: { label: "See renewals", roles: ["owner", "manager"] },
    edit: { label: "Add, keep and cancel", roles: ["owner", "manager"] },
  },
  settings: {
    remindDays: whole("Remind me this many days before the last day to cancel", {
      initial: 30,
      min: 1,
      max: 180,
    }),
  },
  tables: {
    contracts: {
      ...contractInput,
      /** The day that was asked for, so a contract of the 31st goes back to it after February. */
      dayOfMonth: whole("Day of month", { min: 1, max: 31 }),
      state: choice("State", STATES, "active"),
      endsOn: optional(day("Ends on")),
      reason: optionalText("Reason", { max: 300 }),
    },
  },
});

export type RenewalsCtx = Ctx<typeof renewals>;
export type Contract = RowOf<typeof renewals, "contracts">;
