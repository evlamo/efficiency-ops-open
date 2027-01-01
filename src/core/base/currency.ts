import type { Ctx, CurrencyAmount } from "../contract.ts";
import { fingerprint } from "../engine.ts";
import type { base } from "./schema.ts";

/** The module schema says which settings are money. Count only saved values,
 * not the suggested limits a new company has never entered. */
function savedAmounts(ctx: Ctx<typeof base>): CurrencyAmount[] {
  return ctx.modules.flatMap(({ id, name, settings }) => {
    const saved = ctx.tables.modules.get(id).settings;
    return Object.entries(settings).flatMap(([key, field]) => {
      const cents = saved[key];
      return field.kind === "money" && typeof cents === "number"
        ? [{ kind: `${name}: ${field.label}`, id: key, cents }]
        : [];
    });
  });
}

/** Rebuilt in the save transaction. Replacing an amount with another of the
 * same size must invalidate the question too, so include the record ids. */
export function currencyImpact(ctx: Ctx<typeof base>) {
  const amounts = [
    ...ctx.collect.currencyAmounts(),
    ...ctx.tables.costs.list().map(({ id, yearlyCents }) => ({
      kind: "Yearly tool and running costs",
      id,
      cents: yearlyCents,
    })),
    ...savedAmounts(ctx),
  ].filter(({ cents }) => cents !== 0);
  const counts: Record<string, number> = {};
  for (const { kind } of amounts) counts[kind] = (counts[kind] ?? 0) + 1;
  const { currency, version } = ctx.company;
  return {
    counts,
    example: amounts[0]?.cents ?? 0,
    review: amounts.length ? fingerprint([currency, version, amounts]) : "",
  };
}
