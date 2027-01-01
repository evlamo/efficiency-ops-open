import { formatDay } from "../../core/days.ts";
import { id, list, money, optional, ref, text, version } from "../../core/fields.ts";
import { formatMoney } from "../../core/money.ts";
import { Refusal, refuse } from "../../core/refusal.ts";
import { reviewAgain, reviewField, reviewOf, senderOf } from "../../core/sender.ts";
import { checkCurrency } from "./currency.ts";
import { draftDetails, fullInvoice, unbilledLines, untaxedCents } from "./queries.ts";
import { brokenWork, taxRateFor, toLine, workOn } from "./rules.ts";
import {
  type Invoice,
  type InvoicesCtx,
  invoices,
  paymentInput,
  saveDraftInput,
} from "./schema.ts";

const refTo = (invoiceId: string) => `invoices/${invoiceId}`;
const which = { id: id("Invoice"), version: version() };
const workInput = list(
  "Work to bill",
  { ref: id("Work"), shownCents: money("Price before tax", { max: Number.MAX_SAFE_INTEGER }) },
  { max: 200 },
);

function getDraft(ctx: InvoicesCtx, invoiceId: string): Invoice {
  const invoice = ctx.tables.invoices.get(invoiceId);
  if (invoice.state !== "draft") {
    refuse("conflict", "This invoice was already sent. Void it and make a new one instead.");
  }
  return invoice;
}

/** The lines for the chosen work. Prices come from the modules, never from the browser. */
function linesFor(
  ctx: InvoicesCtx,
  customerId: string,
  work: readonly { ref: string; shownCents: number }[],
) {
  const offered = Map.groupBy(unbilledLines(ctx, customerId), (line) => line.ref);
  for (const { ref, shownCents } of work) {
    const lines = offered.get(ref);
    if (lines && untaxedCents(lines) !== shownCents) {
      throw new Refusal(
        "conflict",
        "A price changed. Nothing was saved. Check the amounts before billing.",
        {},
        { isStale: true },
      );
    }
  }
  return [...new Set(work.map((item) => item.ref))].flatMap((workRef) => {
    const lines = offered.get(workRef);
    if (lines) return lines.map(toLine);
    return refuse(
      "conflict",
      "Some of this work was just billed or changed. Check the list and try again.",
    );
  });
}

/** One invoice has one tax rate, and a quote keeps the rate the customer accepted. */
function assertOneTaxRate(ctx: InvoicesCtx, lines: Invoice["lines"]): void {
  if (taxRateFor(lines, ctx.company.taxPercent) !== null) return;
  refuse(
    "conflict",
    "The tax rate changed after a quote on this invoice was accepted. Bill that quote on its own invoice, so its total stays as agreed.",
  );
}

/** Holds the work from the moment a draft has it, so no other invoice can take it. */
function claim(ctx: InvoicesCtx, invoiceId: string, lines: Invoice["lines"]): void {
  for (const workRef of workOn(lines)) ctx.claims.take(workRef, refTo(invoiceId));
}

export const actions = {
  addInvoice: invoices.action({
    permission: "edit",
    input: {
      customerId: ref("Customer", "customers"),
      jobId: optional(id("Job")),
      work: workInput,
    },
    run(ctx, { customerId, jobId, work }) {
      const customer = ctx.base.customer(customerId);
      if (jobId && ctx.base.job(jobId).customerId !== customerId) {
        refuse("conflict", "This job belongs to another customer.");
      }
      const lines = linesFor(ctx, customerId, work);
      checkCurrency(ctx, lines);
      assertOneTaxRate(ctx, lines);
      const invoice = ctx.tables.invoices.add({
        customerId,
        jobId,
        lines,
        dueDays: ctx.settings.dueDays,
        note: "",
        state: "draft",
        number: "",
        sentOn: null,
        dueOn: null,
        toName: "",
        toContact: "",
        toAddress: "",
        taxName: "",
        taxPercent: 0,
        terms: "",
        ...senderOf(ctx.company),
      });
      claim(ctx, invoice.id, invoice.lines);
      ctx.history(refTo(invoice.id), `Started an invoice for ${customer.name}`);
      return { id: invoice.id };
    },
  }),

  addWork: invoices.action({
    permission: "edit",
    input: { id: id("Invoice"), version: version(), work: { ...workInput, min: 1 } },
    run(ctx, input) {
      const draft = getDraft(ctx, input.id);
      const added = linesFor(ctx, draft.customerId, input.work);
      const lines = [...draft.lines, ...added];
      if (lines.length > 200) refuse("conflict", "An invoice can have at most 200 lines.");
      checkCurrency(ctx, lines);
      assertOneTaxRate(ctx, lines);
      ctx.tables.invoices.change(input.id, { lines }, input.version);
      claim(ctx, input.id, added);
      ctx.history(refTo(input.id), `Added ${added.length === 1 ? "a line" : "lines"}`);
    },
  }),

  saveDraft: invoices.action({
    permission: "edit",
    input: saveDraftInput,
    run(ctx, { id: invoiceId, version: seen, ...values }) {
      const draft = getDraft(ctx, invoiceId);
      ctx.tables.invoices.get(invoiceId, seen);
      const work = new Map(draft.lines.map((line) => [line.workRef, line]));
      const lines = values.lines.map((line) => {
        if (line.workRef === null) return { ...line, jobId: null, taxPercent: null, day: null };
        const from = work.get(line.workRef);
        // A draft of an older version has no day on its lines.
        const { jobId = null, taxPercent = null, day = null } = from ?? {};
        if (from) return { ...line, jobId, taxPercent, day };
        return refuse("conflict", "Add work from the list of unbilled work, not by hand.");
      });
      const broken = brokenWork(draft.lines, lines);
      if (broken) {
        const title = ctx.collect.describe(broken)?.title ?? "this work";
        refuse("invalid", "Some fields need another look.", {
          lines: `The lines from ${title} must be billed together. Remove all of them, or press Cancel to get the missing one back.`,
        });
      }
      checkCurrency(ctx, lines);
      assertOneTaxRate(ctx, lines);
      const kept = new Set(workOn(lines));
      const freed = workOn(draft.lines).filter((workRef) => !kept.has(workRef));
      ctx.claims.release(refTo(invoiceId), freed);
      ctx.tables.invoices.change(invoiceId, { ...values, lines }, seen);
      ctx.history(refTo(invoiceId), "Changed the draft");
    },
  }),

  deleteDraft: invoices.action({
    permission: "edit",
    input: which,
    run(ctx, input) {
      const draft = getDraft(ctx, input.id);
      ctx.claims.release(refTo(input.id));
      ctx.tables.invoices.remove(input.id, input.version);
      const { name } = ctx.base.customer(draft.customerId);
      ctx.history(refTo(input.id), `Deleted the draft invoice for ${name}`);
    },
  }),

  sendInvoice: invoices.action({
    permission: "edit",
    input: { ...which, review: reviewField, totalCents: money("Total shown", { min: 0 }) },
    run(ctx, input) {
      const draft = getDraft(ctx, input.id);
      checkCurrency(ctx, draft.lines);
      if (draft.version !== input.version) reviewAgain("invoice");
      if (draft.lines.length === 0) refuse("conflict", "Add at least one line first.");
      const { balance } = fullInvoice(ctx, input.id);
      if (balance.totalCents !== input.totalCents) {
        reviewAgain("invoice", formatMoney(balance.totalCents, ctx.company.currency));
      }
      if (reviewOf(ctx, draft, ctx.settings.terms) !== input.review) reviewAgain("invoice");
      assertOneTaxRate(ctx, draft.lines);
      if (balance.totalCents <= 0) refuse("conflict", "The total has to be more than zero.");
      const number = `INV-${ctx.nextNumber("invoices", 1001)}`;
      const details = draftDetails(ctx, draft, ctx.base.customer(draft.customerId));
      ctx.tables.invoices.change(input.id, { ...details, state: "sent", number }, input.version);
      const total = formatMoney(balance.totalCents, ctx.company.currency);
      const due = formatDay(details.dueOn, true);
      ctx.history(refTo(input.id), `Marked ${number} as sent: ${total}, due ${due}`);
    },
  }),

  recordPayment: invoices.action({
    permission: "edit",
    input: { ...paymentInput, ...which },
    run(ctx, { id: invoiceId, version: seen, ...payment }) {
      const { balance, state, sentOn, currency } = fullInvoice(ctx, invoiceId);
      if (state !== "sent") refuse("conflict", "Only a sent invoice can be paid.");
      if (balance.owedCents === 0) refuse("conflict", "This invoice is already paid.");
      // A payment changes what is owed, so it counts as a change of the invoice.
      ctx.tables.invoices.change(invoiceId, {}, seen);
      const shown = (cents: number) => formatMoney(cents, currency);
      if (payment.amountCents > balance.owedCents) {
        refuse("invalid", "Some fields need another look.", {
          amountCents: `Only ${shown(balance.owedCents)} is still owed.`,
        });
      }
      if (payment.paidOn > ctx.today) {
        refuse("invalid", "Some fields need another look.", {
          paidOn: "This date is in the future.",
        });
      }
      if (sentOn && payment.paidOn < sentOn) {
        refuse("invalid", "Some fields need another look.", {
          paidOn: `The invoice was sent on ${formatDay(sentOn, true)}. Pick that day or a later one.`,
        });
      }
      ctx.tables.payments.add({ ...payment, invoiceId, undoes: null });
      ctx.history(refTo(invoiceId), `Recorded a payment of ${shown(payment.amountCents)}`);
    },
  }),

  undoPayment: invoices.action({
    permission: "edit",
    /** The version is that of the invoice, because a payment itself never changes. */
    input: {
      id: id("Payment"),
      version: version(),
      reason: text("What went wrong?", { max: 300 }),
    },
    run(ctx, input) {
      const { invoiceId, amountCents, method, undoes } = ctx.tables.payments.get(input.id);
      if (undoes !== null || ctx.tables.payments.list({ undoes: input.id }).length > 0) {
        refuse("conflict", "This payment was already undone.");
      }
      const { currency } = ctx.tables.invoices.change(invoiceId, {}, input.version);
      ctx.tables.payments.add({
        invoiceId,
        method,
        amountCents: -amountCents,
        paidOn: ctx.today,
        note: input.reason,
        undoes: input.id,
      });
      const amount = formatMoney(amountCents, currency);
      ctx.history(refTo(invoiceId), `Undid the payment of ${amount}: ${input.reason}`);
    },
  }),

  voidInvoice: invoices.action({
    permission: "edit",
    input: { ...which, reason: text("Why void it?", { max: 300 }) },
    run(ctx, input) {
      const { state, balance, number } = fullInvoice(ctx, input.id);
      if (state === "draft") refuse("conflict", "This is a draft. Delete it instead.");
      if (state === "void") refuse("conflict", "This invoice is already void.");
      if (balance.paidCents !== 0) refuse("conflict", "Undo its payments first.");
      ctx.tables.invoices.get(input.id, input.version);
      ctx.claims.release(refTo(input.id));
      ctx.tables.invoices.change(input.id, { state: "void" });
      ctx.history(refTo(input.id), `Voided ${number}: ${input.reason}`);
    },
  }),
};
