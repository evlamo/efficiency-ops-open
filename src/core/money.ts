/*
 * Money is whole cents, quantities are whole hundredths (150 is 1.5), and
 * percentages are whole hundredths of a percent (825 is 8.25%).
 *
 * One rounding rule everywhere: round each line half up to a cent, then add up
 * the rounded lines, then work out tax once on the taxable sum.
 */

export interface PricedLine {
  quantity: number;
  unitCents: number;
  taxable: boolean;
}

export interface Totals {
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
}

/** Rounds half away from zero, so a discount rounds the same way as the price it reduces. */
export function divideRounded(value: number, by: number): number {
  return Math.sign(value) * Math.floor((Math.abs(value) * 2 + by) / (by * 2));
}

export function lineCents(line: PricedLine): number {
  return divideRounded(line.quantity * line.unitCents, 100);
}

export function percentOf(cents: number, percent: number): number {
  return divideRounded(cents * percent, 10_000);
}

export function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** What the taxed lines add up to. */
export function taxedCents(lines: readonly PricedLine[]): number {
  return sum(lines.filter((line) => line.taxable).map(lineCents));
}

export function totalsOf(lines: readonly PricedLine[], taxPercent: number): Totals {
  const subtotalCents = sum(lines.map(lineCents));
  const taxCents = percentOf(taxedCents(lines), taxPercent);
  return { subtotalCents, taxCents, totalCents: subtotalCents + taxCents };
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

/** Shows a stored hundredths value: 150 becomes "1.5", 200 becomes "2". */
export function formatHundredths(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value / 100);
}

/** A comma or a space only separates thousands. "12,50" must never be read as 1250. */
const TYPED_NUMBER =
  /^(-?)\s*\$?\s*(-?)(\d+|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,2}(?:\s\d{3})+)(?:\.(\d{1,2}))?\s*%?$/;

/** Reads what a person typed ("1,250.5" or "$40") as whole hundredths, or null if it is not a number. */
export function parseHundredths(typed: string): number | null {
  const match = TYPED_NUMBER.exec(typed.trim());
  if (!match || (match[1] && match[2])) return null;
  const whole = Number(match[3]?.replace(/[,\s]/g, ""));
  const value = whole * 100 + Number((match[4] ?? "").padEnd(2, "0"));
  return match[1] || match[2] ? -value : value;
}
