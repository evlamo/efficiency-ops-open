/* The priced lines on quotes and invoices. */
import { flag, longText, money, quantity } from "./fields.ts";
import { formatHundredths, lineCents, type PricedLine, percentOf, sum } from "./money.ts";

const MAX_CENTS = 1_000_000_00;

export const quoteLine = {
  description: { ...longText("Description", { max: 500 }), optional: false },
  quantity: quantity("Quantity"),
  unitCents: money("Unit price", { max: MAX_CENTS }),
  taxable: flag("Taxable", true),
} as const;

/** Like a quote line, but may be negative, for a discount or a correction. */
export const invoiceLine = {
  ...quoteLine,
  unitCents: money("Unit price", { min: -MAX_CENTS, max: MAX_CENTS }),
} as const;

export interface Line extends PricedLine {
  description: string;
}

/**
 * A percentage off, written as lines of their own. Taxed and untaxed work get
 * separate lines, so tax is taken only on what is left of the taxed part.
 */
export function discountLines(lines: readonly Line[], percent: number): Line[] {
  if (percent === 0) return [];
  const amounts = [true, false].map((taxable) => {
    const part = lines.filter((line) => line.taxable === taxable);
    return { taxable, cents: percentOf(sum(part.map(lineCents)), percent) };
  });
  const used = amounts.filter(({ cents }) => cents > 0);
  return used.map(({ taxable, cents }) => {
    const scope = used.length === 1 ? "" : taxable ? " on taxable items" : " on nontaxable items";
    return {
      description: `Discount ${formatHundredths(percent)}%${scope}`,
      quantity: 100,
      unitCents: -cents,
      taxable,
    };
  });
}
