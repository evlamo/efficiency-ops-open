/* What Renewals adds to screens it does not own. */

import type { Lists } from "../../core/contract.ts";
import { formatDay } from "../../core/days.ts";
import { formatMoney } from "../../core/money.ts";
import { listContracts, yearlyTotal } from "./queries.ts";
import { cancelBy, decisionTone, STATE_TONES, yearlyCents } from "./rules.ts";
import { type renewals, STATES } from "./schema.ts";

export const lists: Lists<typeof renewals> = {
  currencyAmounts: (ctx) =>
    ctx.tables.contracts
      .list()
      .map(({ id, costCents }) => ({ kind: "Contracts", id, cents: costCents })),
  attention: (ctx) =>
    listContracts(ctx)
      .filter(({ due }) => due)
      .map((contract) => {
        const passed = contract.cancelBy < ctx.today;
        const lastDay = `${passed ? "was" : "is"} ${formatDay(contract.cancelBy, true)}`;
        const yearly = formatMoney(contract.yearlyCents, ctx.company.currency);
        return {
          ref: `renewals/${contract.id}`,
          text: `Keep or cancel ${contract.name}`,
          detail: contract.ranOut
            ? `It expired on ${formatDay(contract.renewsOn, true)}. ${yearly} a year`
            : `Last day to cancel ${lastDay}. ${yearly} a year`,
          tone: decisionTone(contract, ctx.today),
        };
      }),

  figures(ctx) {
    return [
      {
        label: "Contract costs per year",
        value: yearlyTotal(listContracts(ctx)),
        kind: "money",
        path: "renewals",
      },
    ];
  },

  describe(ctx, id) {
    const contract = ctx.tables.contracts.find(id);
    if (!contract) return null;
    return {
      ref: `renewals/${contract.id}`,
      title: contract.name,
      state: STATES[contract.state],
      tone: STATE_TONES[contract.state],
      day: contract.endsOn ?? cancelBy(contract),
      amountCents: yearlyCents(contract),
    };
  },
};
