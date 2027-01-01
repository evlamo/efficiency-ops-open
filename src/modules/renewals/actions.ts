import { changesIn } from "../../core/changes.ts";
import { formatDay } from "../../core/days.ts";
import { type Infer, id, version } from "../../core/fields.ts";
import { formatMoney } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import { cancelBy, dayOfMonth, isDue, keptUntil, noticeFits, yearlyCents } from "./rules.ts";
import {
  type Contract,
  cancelInput,
  contractInput,
  type RenewalsCtx,
  renewals,
  undoInput,
} from "./schema.ts";

type ContractInput = Infer<typeof contractInput>;

const refTo = (contract: Pick<Contract, "id">) => `renewals/${contract.id}`;

function getActive(ctx: RenewalsCtx, contractId: string): Contract {
  const contract = ctx.tables.contracts.get(contractId);
  if (contract.state !== "active")
    refuse("conflict", "This contract is canceled. Undo the cancellation first.");
  return contract;
}

function refuseFields(problems: Record<string, string>): void {
  if (Object.keys(problems).length > 0) {
    refuse("invalid", "Some fields need another look.", problems);
  }
}

/** A date that was saved before may be in the past. A new one may not. */
function checkInput(ctx: RenewalsCtx, input: ContractInput, before?: Contract): void {
  const problems: Record<string, string> = {};
  if (input.renewsOn !== before?.renewsOn && input.renewsOn < ctx.today) {
    problems.renewsOn = "Pick the next renewal date, today or later.";
  }
  if (!noticeFits(input)) problems.noticeDays = "The notice period cannot be longer than the term.";
  refuseFields(problems);
}

function logCostChange(ctx: RenewalsCtx, before: Contract, costCents: number): void {
  if (before.costCents === costCents) return;
  const [from, to] = [before.costCents, costCents].map((cents) =>
    formatMoney(cents, ctx.company.currency),
  );
  ctx.history(refTo(before), `Cost per term changed from ${from} to ${to}`);
}

export const actions = {
  add: renewals.action({
    permission: "edit",
    input: contractInput,
    run(ctx, input) {
      checkInput(ctx, input);
      const contract = ctx.tables.contracts.add({
        ...input,
        dayOfMonth: dayOfMonth(input.renewsOn),
        state: "active",
        endsOn: null,
        reason: "",
      });
      const what = input.autoRenews ? "renews" : "expires";
      ctx.history(refTo(contract), `Added, ${what} on ${formatDay(input.renewsOn, true)}`);
      return { id: contract.id };
    },
  }),

  edit: renewals.action({
    permission: "edit",
    input: { ...contractInput, id: id("Contract"), version: version() },
    run(ctx, { id: contractId, version: seen, ...values }) {
      const before = getActive(ctx, contractId);
      checkInput(ctx, values, before);
      const moved = values.renewsOn !== before.renewsOn;
      const wantedDay = moved ? dayOfMonth(values.renewsOn) : before.dayOfMonth;
      ctx.tables.contracts.change(contractId, { ...values, dayOfMonth: wantedDay }, seen);
      // The date and the cost have words of their own.
      const { renewsOn: _date, costCents: _cost, ...others } = contractInput;
      const changes = changesIn(others, before, values, { name: { label: "Name" } });
      const [from, to] = [before.renewsOn, values.renewsOn].map((date) => formatDay(date, true));
      const line = moved
        ? `Changed the details, and the date from ${from} to ${to}`
        : "Changed the details";
      ctx.history(refTo(before), [line, ...changes].join(". "));
      logCostChange(ctx, before, values.costCents);
    },
  }),

  keep: renewals.action({
    permission: "edit",
    input: { id: id("Contract"), version: version(), costCents: contractInput.costCents },
    run(ctx, { id: contractId, version: seen, costCents }) {
      const before = getActive(ctx, contractId);
      const due = isDue(before, ctx.today, ctx.settings.remindDays);
      const renewsOn = due ? keptUntil(before, ctx.today) : before.renewsOn;
      // Saved first, so pressing Keep twice gets the message about an old version. Refusing undoes it.
      const kept = ctx.tables.contracts.change(contractId, { renewsOn, costCents }, seen);
      if (!due) {
        const lastDay = formatDay(cancelBy(before), true);
        const message = `There is nothing to decide yet. The last day to cancel is ${lastDay}.`;
        refuse("conflict", message);
      }
      const yearly = formatMoney(yearlyCents(kept), ctx.company.currency);
      ctx.history(refTo(kept), `Kept until ${formatDay(renewsOn, true)}. ${yearly} a year`);
      logCostChange(ctx, before, costCents);
    },
  }),

  cancel: renewals.action({
    permission: "edit",
    input: { ...cancelInput, id: id("Contract"), version: version() },
    run(ctx, { id: contractId, version: seen, endsOn, reason }) {
      const contract = getActive(ctx, contractId);
      if (endsOn < ctx.today) refuseFields({ endsOn: "Pick today or a later day." });
      ctx.tables.contracts.change(contractId, { state: "cancelled", endsOn, reason }, seen);
      ctx.history(refTo(contract), `Canceled, ends on ${formatDay(endsOn, true)}: ${reason}`);
    },
  }),

  undoCancel: renewals.action({
    permission: "edit",
    input: { ...undoInput, id: id("Contract"), version: version() },
    run(ctx, { id: contractId, version: seen, reason }) {
      const contract = ctx.tables.contracts.get(contractId);
      if (contract.state !== "cancelled") refuse("conflict", "This contract is not canceled.");
      ctx.tables.contracts.change(contractId, { state: "active", endsOn: null, reason: "" }, seen);
      ctx.history(refTo(contract), `Undid the cancellation: ${reason}`);
    },
  }),
};
