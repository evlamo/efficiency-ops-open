import type { Customer } from "../../core/contract.ts";
import { addDays } from "../../core/days.ts";
import { id, ref } from "../../core/fields.ts";
import type { BillableLine } from "../../core/links.ts";
import { totalsOf } from "../../core/money.ts";
import { reviewOf, senderOf } from "../../core/sender.ts";
import { currencyProblem, draftProblem } from "./currency.ts";
import { type Balance, balanceOf, taxRateFor, withYear } from "./rules.ts";
import { type Invoice, type InvoicesCtx, invoices, METHODS } from "./schema.ts";

/** An invoice with its balance. A draft shows the tax, customer and company details of today. */
export type FullInvoice = Invoice & { balance: Balance };

function complete(ctx: InvoicesCtx, invoice: Invoice, customer: Customer): FullInvoice {
  const payments = ctx.tables.payments.list({ invoiceId: invoice.id });
  const now = invoice.state === "draft" ? draftDetails(ctx, invoice, customer) : {};
  const shown = { ...invoice, ...now };
  return { ...shown, balance: balanceOf(shown, payments, ctx.today) };
}

/** What sending would write on the invoice if it happened now. */
export function draftDetails(ctx: InvoicesCtx, { dueDays, lines }: Invoice, customer: Customer) {
  const { taxPercent } = ctx.company;
  return {
    lines: lines.map((line) => withYear(line, ctx.today)),
    sentOn: ctx.today,
    dueOn: addDays(ctx.today, dueDays),
    toName: customer.name,
    toContact: customer.contact,
    toAddress: customer.address,
    taxName: ctx.company.taxName,
    taxPercent: taxRateFor(lines, taxPercent) ?? taxPercent,
    terms: ctx.settings.terms,
    ...senderOf(ctx.company),
  };
}

export function fullInvoice(ctx: InvoicesCtx, invoiceId: string): FullInvoice {
  const invoice = ctx.tables.invoices.get(invoiceId);
  return complete(ctx, invoice, ctx.base.customer(invoice.customerId));
}

/** Newest first. */
export function fullInvoices(ctx: InvoicesCtx, where: Partial<Invoice> = {}): FullInvoice[] {
  const customers = new Map(ctx.base.customers().map((customer) => [customer.id, customer]));
  return ctx.tables.invoices
    .list(where)
    .reverse()
    .map((invoice) =>
      complete(
        ctx,
        invoice,
        customers.get(invoice.customerId) ?? ctx.base.customer(invoice.customerId),
      ),
    );
}

/** Work of one customer that is on no invoice yet, from every module that is on. */
export function unbilledLines(ctx: InvoicesCtx, customerId: string): BillableLine[] {
  const offered = ctx.collect.billable(customerId).flatMap(({ value }) => value);
  return offered.map((line) => withYear(line, ctx.today));
}

export function untaxedCents(lines: readonly BillableLine[]): number {
  return totalsOf(lines, 0).subtotalCents;
}

function unbilledWork(ctx: InvoicesCtx, customerId: string) {
  return ctx.collect.billable(customerId).flatMap(({ moduleName, value }) => {
    const byRef = Map.groupBy(value, (line) => line.ref);
    return [...byRef].map(([workRef, lines]) => {
      const [first] = lines;
      const job = first?.jobId ? ctx.base.job(first.jobId) : null;
      const title =
        lines.length === 1
          ? first && withYear(first, ctx.today).description
          : ctx.collect.describe(workRef)?.title;
      return {
        ref: workRef,
        title: title ?? first?.description ?? "",
        about: [moduleName, job && `${job.number} ${job.title}`].filter(Boolean).join(", "),
        jobId: first?.jobId ?? null,
        blocked: currencyProblem(ctx, workRef),
        cents: untaxedCents(lines),
      };
    });
  });
}

export const queries = {
  invoices: invoices.query({
    permission: "see",
    input: {},
    run: (ctx) =>
      fullInvoices(ctx).map(
        ({ id: invoiceId, number, toName, sentOn, dueOn, lines, currency, balance }) => ({
          id: invoiceId,
          number,
          customerName: toName,
          /** Tells drafts apart, which have no number yet. */
          firstLine: lines[0]?.description ?? "",
          lineCount: lines.length,
          sentOn: balance.state === "draft" ? null : sentOn,
          dueOn: balance.state === "draft" ? null : dueOn,
          currency,
          ...balance,
        }),
      ),
  }),

  payments: invoices.query({
    permission: "see",
    input: {},
    run(ctx) {
      const paid = new Map(ctx.tables.invoices.list().map((row) => [row.id, row]));
      return ctx.tables.payments.list().map((payment) => ({
        id: payment.id,
        invoiceId: payment.invoiceId,
        number: paid.get(payment.invoiceId)?.number ?? "",
        customerName: paid.get(payment.invoiceId)?.toName ?? "",
        currency: paid.get(payment.invoiceId)?.currency ?? ctx.company.currency,
        amountCents: payment.amountCents,
        paidOn: payment.paidOn,
        method: METHODS[payment.method],
        note: payment.note,
      }));
    },
  }),

  invoice: invoices.query({
    permission: "see",
    input: { id: id("Invoice") },
    run(ctx, input) {
      const invoice = fullInvoice(ctx, input.id);
      const payments = ctx.tables.payments.list({ invoiceId: input.id });
      const undone = new Set(payments.map(({ undoes }) => undoes));
      const jobIds = new Set([invoice.jobId, ...invoice.lines.map(({ jobId }) => jobId)]);
      return {
        invoice,
        blocked: invoice.state === "draft" ? draftProblem(ctx, invoice.lines) : null,
        review: reviewOf(ctx, invoice, ctx.settings.terms),
        payments: payments.map((payment) => ({
          ...payment,
          canUndo: payment.undoes === null && !undone.has(payment.id),
        })),
        jobs: [...jobIds].flatMap((jobId) => ctx.collect.describe(`jobs/${jobId}`) ?? []),
        /** More work of this customer that could go on a draft. */
        work: invoice.state === "draft" ? unbilledWork(ctx, invoice.customerId) : [],
      };
    },
  }),

  /** Every customer, with what could be billed right now. */
  ready: invoices.query({
    permission: "see",
    input: {},
    run: (ctx) =>
      ctx.base
        .customers()
        .map(({ id: customerId, name }) => ({
          id: customerId,
          name,
          cents: untaxedCents(
            unbilledLines(ctx, customerId).filter(({ ref }) => !currencyProblem(ctx, ref)),
          ),
        }))
        .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name)),
  }),

  work: invoices.query({
    permission: "see",
    input: { customerId: ref("Customer", "customers") },
    run: (ctx, { customerId }) => ({
      customerName: ctx.base.customer(customerId).name,
      work: unbilledWork(ctx, customerId),
    }),
  }),
};
