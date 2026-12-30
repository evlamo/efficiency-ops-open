import type { Day } from "../../core/days.ts";
import { id } from "../../core/fields.ts";
import { sum } from "../../core/money.ts";
import {
  cancelBy,
  endIfCancelled,
  hasRunOut,
  isDue,
  keptUntil,
  lateNote,
  passedNote,
  yearlyCents,
} from "./rules.ts";
import { type Contract, type RenewalsCtx, renewals } from "./schema.ts";

export interface ContractFacts extends Contract {
  cancelBy: Day;
  yearlyCents: number;
  due: boolean;
  ranOut: boolean;
}

function withFacts(ctx: RenewalsCtx, contract: Contract): ContractFacts {
  return {
    ...contract,
    cancelBy: cancelBy(contract),
    yearlyCents: yearlyCents(contract),
    due: isDue(contract, ctx.today, ctx.settings.remindDays),
    ranOut: hasRunOut(contract, ctx.today),
  };
}

/** All of them, the earliest last day to cancel first. */
export function listContracts(ctx: RenewalsCtx): ContractFacts[] {
  return ctx.tables.contracts
    .list()
    .map((contract) => withFacts(ctx, contract))
    .sort((a, b) => a.cancelBy.localeCompare(b.cancelBy));
}

/** What the ones that still run cost in a year. */
export function yearlyTotal(contracts: readonly ContractFacts[]): number {
  const running = contracts.filter(({ state, ranOut }) => state === "active" && !ranOut);
  return sum(running.map((one) => one.yearlyCents));
}

export const queries = {
  contracts: renewals.query({
    permission: "see",
    input: {},
    run(ctx) {
      const contracts = listContracts(ctx);
      return { contracts, yearlyCents: yearlyTotal(contracts) };
    },
  }),

  contract: renewals.query({
    permission: "see",
    input: { id: id("Contract") },
    run(ctx, input) {
      const contract = withFacts(ctx, ctx.tables.contracts.get(input.id));
      return {
        contract,
        passedNote: passedNote(contract, ctx.today),
        lateNote: lateNote(contract, ctx.today),
        /** Null while there is nothing to decide. */
        nextRenewsOn: contract.due ? keptUntil(contract, ctx.today) : null,
        endIfCancelled: endIfCancelled(contract, ctx.today),
      };
    },
  }),
};
