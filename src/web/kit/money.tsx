import type { Currency } from "../../core/base/tables.ts";
import { formatMoney } from "../../core/money.ts";
import { useCurrency } from "../app-context.ts";

interface MoneyProps {
  cents: number;
  /** For a record in a list that keeps its own currency. */
  currency?: Currency;
}

export function Money({ cents, currency }: MoneyProps) {
  const here = useCurrency();
  return <>{formatMoney(cents, currency ?? here)}</>;
}
