/* What Invoices adds to screens and modules it does not own. */
import type { Lists, OfferCode } from "../../core/contract.ts";
import { relativeDay } from "../../core/days.ts";
import {
  type Attention,
  moneyFigures,
  type RecordSummary,
  type RelatedTo,
} from "../../core/links.ts";
import { formatMoney, lineCents, totalsOf } from "../../core/money.ts";
import { currencyProblem } from "./currency.ts";
import { type FullInvoice, fullInvoice, fullInvoices, unbilledLines } from "./queries.ts";
import { STATE_TONES, STATES } from "./rules.ts";
import type { InvoicesCtx, invoices } from "./schema.ts";

/** The deal and job the demo guide follows. */
const GUIDE_WORK = "pipeline/willow-lighting";

function summarize({
  id,
  number,
  toName,
  state,
  sentOn,
  currency,
  balance,
}: FullInvoice): RecordSummary {
  return {
    ref: `invoices/${id}`,
    title: number || `Draft for ${toName}`,
    state: STATES[balance.state],
    tone: STATE_TONES[balance.state],
    day: state === "draft" ? null : sentOn,
    amountCents: balance.totalCents,
    currency,
  };
}

function invoicesFor(ctx: InvoicesCtx, to: RelatedTo): FullInvoice[] {
  const all = fullInvoices(ctx, { customerId: to.customerId });
  if (!("jobId" in to)) return all;
  return all.filter(
    ({ jobId, lines }) => jobId === to.jobId || lines.some((line) => line.jobId === to.jobId),
  );
}

function lateInvoices(ctx: InvoicesCtx): Attention[] {
  return fullInvoices(ctx, { state: "sent" })
    .filter(({ balance }) => balance.state === "late")
    .map(({ id, number, toName, dueOn, currency, balance }) => ({
      ref: `invoices/${id}`,
      text: `${number} was due ${relativeDay(dueOn ?? ctx.today, ctx.today)}`,
      detail: `${toName} still owes ${formatMoney(balance.owedCents, currency)}`,
      tone: "bad",
    }));
}

/**
 * Jobs whose price was typed on an invoice that still counts. A draft without that line bills
 * nothing yet, and neither does an invoice with only recorded work, such as extras on top.
 */
function jobsWithPrice(ctx: InvoicesCtx): Set<string | null> {
  const billed = ctx.tables.invoices
    .list()
    .filter(({ state }) => state !== "void")
    .filter(({ lines }) => {
      const typed = lines.filter(({ workRef }) => workRef === null);
      return totalsOf(typed, 0).subtotalCents > 0;
    });
  return new Set(billed.map(({ jobId }) => jobId));
}

export const offers: OfferCode<typeof invoices, "invoices"> = {
  hasPriceOf: (ctx, jobId) => jobsWithPrice(ctx).has(jobId),
};

/**
 * Finished jobs with a fixed price that nobody billed. A job from a deal has a quote, which is
 * offered as work ready to bill. The price of any other is only typed on its invoice.
 */
function jobsToBill(ctx: InvoicesCtx): Attention[] {
  if (!ctx.can("edit")) return [];
  const billed = jobsWithPrice(ctx);
  return ctx.base
    .jobs({ state: "done", billing: "fixed" })
    .filter(({ id, sourceRef }) => !sourceRef && !billed.has(id))
    .map(({ id, number, title }) => ({
      ref: `jobs/${id}`,
      text: `${number} is done and has no invoice`,
      detail: `${title}, fixed price. Start the invoice from the job`,
      tone: "warn",
    }));
}

export const lists: Lists<typeof invoices> = {
  billedLine(ctx, id, ref) {
    const invoice = ctx.tables.invoices.get(id);
    const lines = invoice.lines.filter(({ workRef }) => workRef === ref);
    const [line] = lines;
    if (!line || lines.length !== 1) return null;
    const currency = invoice.state === "draft" ? ctx.company.currency : invoice.currency;
    const { quantity, unitCents } = line;
    return { currency, quantity, unitCents, amountCents: lineCents(line) };
  },
  currencyAmounts: (ctx) =>
    ctx.tables.invoices.list({ state: "draft" }).map(({ id, lines, version }) => ({
      kind: "Draft invoices",
      id,
      revision: version,
      cents: lines.find((line) => line.unitCents !== 0)?.unitCents ?? 0,
    })),

  attention: (ctx) => [...lateInvoices(ctx), ...jobsToBill(ctx)],

  figures(ctx) {
    const sent = fullInvoices(ctx, { state: "sent" });
    const owed = sent.map(({ currency, balance }) => ({ currency, cents: balance.owedCents }));
    const unbilled = ctx.base.customers().flatMap(({ id }) => unbilledLines(ctx, id));
    const ready = totalsOf(
      unbilled.filter(({ ref }) => !currencyProblem(ctx, ref)),
      0,
    ).subtotalCents;
    return [
      ...moneyFigures(owed, { label: "Still owed to you", path: "invoices" }),
      {
        label: "Work ready to bill",
        value: ready,
        kind: "money",
        path: "invoices/new",
      },
    ];
  },

  related(ctx, to) {
    const records = invoicesFor(ctx, to).map(summarize);
    const job = "jobId" in to ? `&job=${to.jobId}` : "";
    const path = `invoices/new?customer=${to.customerId}${job}`;
    return ctx.can("edit") ? { records, start: { label: "New invoice", path } } : { records };
  },

  guide(ctx) {
    const [job] = ctx.base.jobs({ sourceRef: GUIDE_WORK });
    if (!job) return [];
    const to = { jobId: job.id, customerId: job.customerId };
    const invoice = invoicesFor(ctx, to).find(
      ({ state, lines }) => state !== "void" && lines.length > 0,
    );
    const path = invoice
      ? `invoices/${invoice.id}`
      : `invoices/new?customer=${job.customerId}&job=${job.id}`;
    return [
      { order: 70, text: "Create the invoice for that job", path, done: invoice !== undefined },
      { order: 80, text: "Mark the invoice as sent", path, done: invoice?.state === "sent" },
      {
        order: 90,
        text: "The customer paid. Record the payment",
        path,
        done: invoice?.balance.state === "paid",
      },
    ];
  },

  describe: (ctx, id) => (ctx.tables.invoices.find(id) ? summarize(fullInvoice(ctx, id)) : null),
};
