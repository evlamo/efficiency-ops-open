import { BILLING } from "../../core/base/tables.ts";
import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  id,
  list,
  longText,
  optional,
  percent,
  ref,
  text,
  whole,
} from "../../core/fields.ts";
import { quoteLine } from "../../core/lines.ts";
import { senderFields } from "../../core/sender.ts";

export const STAGES = { new: "To quote", quoted: "Quote sent", won: "Won", lost: "Lost" } as const;

const DISCOUNT_STATES = {
  none: "Not needed",
  waiting: "Waiting for approval",
  approved: "Approved",
  declined: "Declined",
} as const;

export const dealInput = {
  title: text("What do they want?", { max: 160 }),
  customerId: ref("Customer", "customers"),
  ownerId: ref("Assigned to", "people"),
  notes: longText("Notes", { hint: "Only the office sees these." }),
};

export const quoteInput = {
  lines: list("Quote lines", quoteLine, { min: 1, max: 60 }),
  discountPercent: percent("Discount", { max: 9000 }),
  billing: choice("Billing", BILLING, "fixed"),
};

export const pipeline = defineSchema({
  id: "pipeline",
  name: "Pipeline",
  summary: "Deals and quotes, from first call to won or lost.",
  order: 10,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "See deals", roles: ["owner", "manager"] },
    edit: { label: "Add deals, write and send quotes", roles: ["owner", "manager"] },
    bigDiscounts: { label: "Give any discount without asking", roles: ["owner"] },
  },
  settings: {
    discountLimit: percent("Discount that needs approval", {
      initial: 1000,
      hint: "Anything above this needs approval, unless an owner sends the quote.",
    }),
    quoteDays: whole("Quotes stay valid for", { initial: 30, min: 1, max: 365, hint: "Days." }),
    quoteTerms: longText("Text at the bottom of a quote", {
      initial: "Prices are good while this quote is valid. Work starts once you accept.",
      max: 600,
    }),
  },
  tables: {
    deals: {
      ...dealInput,
      ...quoteInput,
      stage: choice("Stage", STAGES, "new"),
      /** Given when the quote is first sent. */
      quoteNumber: text("Quote number"),
      taxPercent: percent("Tax rate"),
      discountState: choice("Discount", DISCOUNT_STATES, "none"),
      sentOn: optional(day("Sent on")),
      validUntil: optional(day("Valid until")),
      closedOn: optional(day("Closed on")),
      lostReason: text("Why it was lost"),
      jobId: optional(id("Job")),
      /** From here on it is filled in when the quote is sent, and stays until it is changed. */
      quoteTitle: text("Title on the quote"),
      toName: text("Customer name"),
      toContact: text("Contact"),
      toAddress: longText("Customer address"),
      ...senderFields,
      taxName: text("Tax name"),
      terms: longText("Text at the bottom of the quote"),
    },
  },
});

export type PipelineCtx = Ctx<typeof pipeline>;
export type Deal = RowOf<typeof pipeline, "deals">;
