import { formatMoney } from "../../core/money.ts";
import { useApp } from "../app-context.ts";

export function Money({ cents }: { cents: number }) {
  return <>{formatMoney(cents, useApp().company.currency)}</>;
}
