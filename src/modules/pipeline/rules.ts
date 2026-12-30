/* What is true about a deal. No reading or writing here. */

import type { Company } from "../../core/contract.ts";
import { discountLines, type Line } from "../../core/lines.ts";
import type { Tone } from "../../core/links.ts";
import {
  formatHundredths,
  formatMoney,
  sum,
  type Totals,
  taxedCents,
  totalsOf,
} from "../../core/money.ts";
import type { Deal } from "./schema.ts";

type Quote = Pick<Deal, "lines" | "discountPercent" | "taxPercent">;

/** The lines as the customer sees them, with the discount as its own line. */
export function linesOf(quote: Pick<Quote, "lines" | "discountPercent">): Line[] {
  return [...quote.lines, ...discountLines(quote.lines, quote.discountPercent)];
}

export function totalOf(quote: Quote): Totals {
  return totalsOf(linesOf(quote), quote.taxPercent);
}

export function discountCents(quote: Pick<Quote, "lines" | "discountPercent">): number {
  return -sum(discountLines(quote.lines, quote.discountPercent).map((line) => line.unitCents));
}

/** The way from the work to the total, for the one who says yes or no to the discount. */
export function sumsOf(
  quote: Quote,
  { taxName, currency }: Pick<Company, "taxName" | "currency">,
): { label: string; cents: number }[] {
  const { subtotalCents, taxCents, totalCents } = totalOf(quote);
  const discount = discountCents(quote);
  const taxed = taxedCents(linesOf(quote));
  // Said only when a part is free of tax, as under the quote itself.
  const on = taxed === subtotalCents ? "" : ` on ${formatMoney(taxed, currency)}`;
  return [
    { label: "Before discount", cents: subtotalCents + discount },
    { label: `Discount ${formatHundredths(quote.discountPercent)}%`, cents: -discount },
    { label: `${taxName} ${formatHundredths(quote.taxPercent)}%${on}`, cents: taxCents },
    { label: "The customer pays", cents: totalCents },
  ];
}

export const STAGE_TONES = {
  new: "neutral",
  quoted: "info",
  won: "good",
  lost: "neutral",
} as const satisfies Record<Deal["stage"], Tone>;

export function isOpen(deal: Pick<Deal, "stage">): boolean {
  return deal.stage === "new" || deal.stage === "quoted";
}

/** What stands between this quote and the customer, from the point of view of one person. */
export type SendStep = "write" | "ready" | "ask" | "waiting" | "declined" | "ownerOnly" | "sent";

export function sendStep(
  deal: Pick<Deal, "stage" | "lines" | "discountPercent" | "discountState">,
  limits: { discountLimit: number; mayGiveAny: boolean; approvalsOn: boolean },
): SendStep {
  if (deal.stage !== "new") return "sent";
  if (deal.lines.length === 0) return "write";
  if (deal.discountPercent <= limits.discountLimit || limits.mayGiveAny) return "ready";
  if (deal.discountState === "approved") return "ready";
  if (!limits.approvalsOn) return "ownerOnly";
  if (deal.discountState === "none") return "ask";
  return deal.discountState;
}
