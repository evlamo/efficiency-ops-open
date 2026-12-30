/* Priced lines and what they add up to, for reading. LineEditor is for changing them. */
import { Fragment } from "react";
import type { Line } from "../../core/lines.ts";
import { formatHundredths, lineCents, type Totals } from "../../core/money.ts";
import { Money } from "./money.tsx";
import { whole } from "./whole.tsx";

export interface Tax {
  name: string;
  percent: number;
}

export function LinesTable({ lines }: { lines: readonly Line[] }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">Description</th>
          <th scope="col" className="number">
            Quantity
          </th>
          <th scope="col" className="number">
            Unit price
          </th>
          <th scope="col" className="number">
            Amount
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          // Shown lines never move, and the same line may appear twice.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <tr key={index}>
            <td className="lines">{whole(line.description)}</td>
            <td className="number">{formatHundredths(line.quantity)}</td>
            <td className="number">
              <Money cents={line.unitCents} />
            </td>
            <td className="number">
              <Money cents={lineCents(line)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface TotalsProps {
  totals: Totals;
  tax: Tax;
  /** What the tax is worked out on, said when that is not the whole subtotal. */
  taxed?: number;
  /** Amounts under the total, by label, such as what was paid. */
  after?: Readonly<Record<string, number>>;
}

export function TotalsList({ totals, tax, taxed, after = {} }: TotalsProps) {
  const isPartTaxed =
    taxed !== undefined && taxed !== totals.subtotalCents && totals.taxCents !== 0;
  const last = Object.keys(after).at(-1);
  return (
    <dl className="totals">
      <dt>Subtotal</dt>
      <dd>
        <Money cents={totals.subtotalCents} />
      </dd>
      <dt>
        {tax.name} {formatHundredths(tax.percent)}%
        {isPartTaxed && (
          <>
            {" "}
            on <Money cents={taxed} />
          </>
        )}
      </dt>
      <dd>
        <Money cents={totals.taxCents} />
      </dd>
      <dt className="total">Total</dt>
      <dd className="total">
        <Money cents={totals.totalCents} />
      </dd>
      {Object.entries(after).map(([label, cents]) => (
        <Fragment key={label}>
          <dt className={label === last ? "total" : undefined}>{label}</dt>
          <dd className={label === last ? "total" : undefined}>
            <Money cents={cents} />
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}

/** The lines of a form that is still being filled in, without the ones that have no numbers yet. */
export function finishedLines(typed: unknown): Line[] {
  return (typed as Line[]).filter(
    ({ quantity, unitCents }) => typeof quantity === "number" && typeof unitCents === "number",
  );
}
