import { CURRENCIES } from "../../core/base/tables.ts";
import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  id,
  list,
  longText,
  money,
  optional,
  optionalText,
  ref,
  text,
} from "../../core/fields.ts";

const MAX_CENTS = 1_000_000_000_00;

export const STATES = {
  waiting: "Waiting",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
} as const;

/** Sums are shown as they are, so they may also be negative. */
const sum = { label: text("What"), cents: money("Amount", { min: -MAX_CENTS, max: MAX_CENTS }) };

export const requestInput = {
  title: text("What do you need?", { max: 160 }),
  amountCents: money("What will it cost?", { hint: "Leave at 0 if it costs nothing." }),
  reason: { ...longText("Why?", { max: 1000 }), optional: false },
};

export const approvals = defineSchema({
  id: "approvals",
  name: "Approvals",
  summary: "Request approval, and see who decided.",
  order: 50,
  uses: [],
  permissions: {
    see: { label: "Ask, and see your own requests", roles: ["owner", "manager", "field"] },
    decide: { label: "Decide requests up to the limit", roles: ["owner", "manager"] },
    decideAny: { label: "Decide requests of any amount", roles: ["owner"] },
  },
  settings: {
    managerLimitCents: money("Office managers can approve up to", {
      initial: 500_00,
      hint: "Anything above this needs an owner.",
    }),
  },
  tables: {
    requests: {
      ...requestInput,
      currency: choice("Currency", CURRENCIES, "USD"),
      kind: text("Type"),
      sums: list("How it adds up", sum),
      /** The record this is about, or null when a person asked directly. */
      about: optional(id("About")),
      askedBy: ref("Requested by", "people"),
      askedOn: day("Asked on"),
      state: choice("State", STATES, "waiting"),
      decidedBy: optional(ref("Decided by", "people")),
      decidedOn: optional(day("Decided on")),
      answer: optionalText("Answer", { max: 500 }),
    },
  },
});

export type ApprovalsCtx = Ctx<typeof approvals>;
export type Request = RowOf<typeof approvals, "requests">;
