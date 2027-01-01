/* What is true about an invoice. No reading or writing here. */
import { type Day, formatDay } from "../../core/days.ts";
import type { BillableLine, Tone } from "../../core/links.ts";
import { sum, type Totals, totalsOf } from "../../core/money.ts";
import type { Invoice, Payment } from "./schema.ts";

export const STATES = {
  draft: "Draft",
  sent: "Sent",
  part: "Partly paid",
  late: "Late",
  paid: "Paid",
  void: "Void",
} as const;

export type InvoiceState = keyof typeof STATES;

export const STATE_TONES = {
  draft: "neutral",
  sent: "info",
  part: "warn",
  late: "bad",
  paid: "good",
  void: "neutral",
} as const satisfies Record<InvoiceState, Tone>;

export interface Balance extends Totals {
  paidCents: number;
  owedCents: number;
  state: InvoiceState;
}

/** The balance is always worked out from the payments and never stored. */
export function balanceOf(
  invoice: Pick<Invoice, "lines" | "taxPercent" | "state" | "dueOn">,
  payments: readonly Pick<Payment, "amountCents">[],
  today: Day,
): Balance {
  const totals = totalsOf(invoice.lines, invoice.taxPercent);
  const paidCents = sum(payments.map(({ amountCents }) => amountCents));
  const isSent = invoice.state === "sent";
  const owedCents = isSent ? totals.totalCents - paidCents : 0;
  return { ...totals, paidCents, owedCents, state: stateOf() };

  function stateOf(): InvoiceState {
    if (invoice.state !== "sent") return invoice.state;
    if (owedCents === 0) return "paid";
    if (invoice.dueOn && invoice.dueOn < today) return "late";
    return paidCents > 0 ? "part" : "sent";
  }
}

/** The refs of the work on these lines, each one once. */
export function workOn(lines: Invoice["lines"]): string[] {
  return [...new Set(lines.flatMap(({ workRef }) => workRef ?? []))];
}

export function toLine({ ref, jobId, ...line }: BillableLine): Invoice["lines"][number] {
  const { description, quantity, unitCents, taxable, taxPercent = null, day = null } = line;
  return { description, quantity, unitCents, taxable, workRef: ref, jobId, taxPercent, day };
}

/** "Tue, Dec 30: Labor" says its year too when the invoice is of another one. */
export function withYear<L extends { description: string; day?: Day | null }>(
  line: L,
  invoiceDay: Day,
): L {
  const { description, day } = line;
  if (!day || day.slice(0, 4) === invoiceDay.slice(0, 4)) return line;
  const short = formatDay(day);
  if (!description.startsWith(`${short}:`)) return line;
  const rest = description.slice(short.length);
  return { ...line, description: `${short}, ${day.slice(0, 4)}${rest}` };
}

/**
 * An invoice has one tax rate: the one a quote on it was accepted with, or else
 * the rate of today. Null when its taxed lines would need more than one.
 */
export function taxRateFor(
  lines: readonly Pick<Invoice["lines"][number], "taxable" | "taxPercent">[],
  todayPercent: number,
): number | null {
  const taxed = lines.filter(({ taxable }) => taxable);
  const [rate = todayPercent, ...others] = new Set(
    taxed.map(({ taxPercent }) => taxPercent ?? todayPercent),
  );
  return others.length === 0 ? rate : null;
}

/** Work of which some lines were taken off a draft and others were not, or null. */
export function brokenWork(before: Invoice["lines"], after: Invoice["lines"]): string | null {
  const countOf = (lines: Invoice["lines"], workRef: string) =>
    lines.filter((line) => line.workRef === workRef).length;
  const isWhole = (workRef: string) => countOf(before, workRef) === countOf(after, workRef);
  return workOn(after).find((workRef) => !isWhole(workRef)) ?? null;
}
