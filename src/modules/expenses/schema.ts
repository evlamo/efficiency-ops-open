import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  flag,
  id,
  money,
  optional,
  optionalText,
  picture,
  ref,
  text,
} from "../../core/fields.ts";

export const STATES = {
  waiting: "Waiting",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Canceled",
} as const;

const CHARGE_HINT =
  "Billed at the amount on the receipt. On a fixed price job, it is added to the price.";

/** Which job a cost belongs to, and whether its customer pays for it. */
export const chargeInput = {
  jobId: optional(ref("Job", "jobs")),
  charge: flag("Charge the customer", false, CHARGE_HINT),
};

const costFacts = {
  title: text("What was it for?", {
    max: 120,
    hint: "Printed on the invoice if you charge the customer.",
  }),
  paidTo: optionalText("Where did you buy it?", { max: 80 }),
  day: day("Date on the receipt", { yearsBack: 1 }),
  amountCents: money("Amount", {
    min: 1,
    max: 100_000_00,
    hint: "Including tax, as on the receipt.",
  }),
  paidWith: choice(
    "Paid with",
    { own: "My own money", company: "Company card or cash" },
    "own",
    "You are reimbursed only if you used your own money.",
  ),
  ...chargeInput,
};

/** In the order of the form: the photo comes first, while the receipt is in your hand. */
export const costInput = { receipt: picture("Photo of the receipt"), ...costFacts };

export const expenses = defineSchema({
  id: "expenses",
  name: "Expenses",
  summary: "Expenses with receipts, approved, reimbursed and billed.",
  order: 40,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "Submit own expenses", roles: ["owner", "manager", "field"] },
    office: { label: "See, approve and reimburse all expenses", roles: ["owner", "manager"] },
  },
  settings: {
    limitCents: money("Expenses above this need approval", {
      initial: 100_00,
      hint: "Someone else has to approve them, unless you are the only one in the office.",
    }),
    taxCosts: flag(
      "Add tax when billing expenses",
      false,
      "Rules vary by state. Ask your accountant.",
    ),
  },
  tables: {
    costs: {
      ...costFacts,
      /** Always the person who handed it in. */
      personId: ref("Paid by", "people"),
      photoId: optional(id("Photo of the receipt")),
      state: choice("State", STATES, "waiting"),
      /** Null when the cost was under the limit. */
      decidedBy: optional(ref("Decided by", "people")),
      /** Why it was declined or cancelled, or what was said with a yes. */
      answer: optionalText("Reason", { max: 500 }),
      paidBackOn: optional(day("Reimbursed on")),
      paidBackBy: optional(ref("Reimbursed by", "people")),
    },
    /** Apart from the costs, because reading every photo to show a list is slow. */
    photos: { photo: picture("Photo") },
  },
});

export type ExpensesCtx = Ctx<typeof expenses>;
export type Cost = RowOf<typeof expenses, "costs">;
