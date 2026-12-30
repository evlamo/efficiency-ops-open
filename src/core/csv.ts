/* Files for a spreadsheet. */

export type Cell = string | number;

/** A text starting with one of these would run as a formula when the file is opened. */
const FORMULA = /^[=+\-@\t\r]/;

function toCell(value: Cell): string {
  if (typeof value === "number") return String(value);
  const safe = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return rows.map((row) => `${row.map(toCell).join(",")}\r\n`).join("");
}

/** Cents as a plain number a spreadsheet can add up, such as "1234.50". */
export function centsForCsv(cents: number): number {
  return cents / 100;
}
