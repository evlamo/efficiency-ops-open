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
  percent,
  ref,
  text,
  version,
  whole,
} from "../../core/fields.ts";
import { invoiceLine } from "../../core/lines.ts";
import { senderFields } from "../../core/sender.ts";

export const METHODS = {
  transfer: "Bank transfer",
  check: "Check",
  card: "Card",
  cash: "Cash",
  other: "Other",
} as const;

const draftLine = {
  ...invoiceLine,
  /** The work this line bills, such as "pipeline/abc". Null for a line typed by hand. */
  workRef: optional(id("Work")),
  jobId: optional(id("Job")),
} as const;

/** As it is kept. The tax rate comes from the work, so it is never typed or sent by the browser. */
const savedLine = {
  ...draftLine,
  /** The rate the customer accepted on a quote. Null when the rate of the day counts. */
  taxPercent: optional(percent("Tax rate on the quote")),
  /** The day the description starts with, when it was offered with one. */
  day: optional(day("Day of the work")),
} as const;

export const draftInput = {
  lines: list("Invoice lines", draftLine, { min: 1, max: 200 }),
  dueDays: whole("Days to pay", { max: 365 }),
  note: longText("Message on the invoice", { max: 1000 }),
};

export const saveDraftInput = { ...draftInput, id: id("Invoice"), version: version() };

export const paymentInput = {
  amountCents: money("Amount", { min: 1 }),
  paidOn: day("Paid on", { yearsBack: 1 }),
  method: choice("Payment method", METHODS, "transfer"),
  note: optionalText("Reference", { hint: "For example, a check number." }),
};

export const invoices = defineSchema({
  id: "invoices",
  name: "Invoices",
  summary: "Bill finished work once, and see who still owes you.",
  order: 60,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "See invoices and payments", roles: ["owner", "manager"] },
    edit: { label: "Send invoices, record payments, void", roles: ["owner", "manager"] },
  },
  settings: {
    dueDays: whole("Days to pay", { initial: 14, max: 365, hint: "For new invoices." }),
    terms: longText("How to pay", {
      initial: "Please include the invoice number with your payment.",
      hint: "Printed at the bottom of every invoice.",
      max: 600,
    }),
  },
  tables: {
    invoices: {
      ...draftInput,
      lines: list("Invoice lines", savedLine, { min: 1, max: 200 }),
      customerId: ref("Customer", "customers"),
      /** The job it was started from, if any. Lines can belong to other jobs. */
      jobId: optional(id("Job")),
      state: choice("State", { draft: "Draft", sent: "Sent", void: "Void" }, "draft"),
      /** Empty on a draft. Everything from here on is filled in when it is sent and then stays. */
      number: text("Number"),
      sentOn: optional(day("Sent on")),
      dueOn: optional(day("Due on")),
      toName: text("Customer name"),
      toContact: text("Contact"),
      toAddress: longText("Address"),
      taxName: text("Tax name"),
      taxPercent: percent("Tax rate"),
      terms: longText("How to pay"),
      ...senderFields,
    },
    /** Payments are never changed. Undoing one adds a second one with the opposite amount. */
    payments: {
      ...paymentInput,
      invoiceId: id("Invoice"),
      undoes: optional(id("Payment")),
    },
  },
});

export type InvoicesCtx = Ctx<typeof invoices>;
export type Invoice = RowOf<typeof invoices, "invoices">;
export type Payment = RowOf<typeof invoices, "payments">;
