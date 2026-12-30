/* What can be done with a cost now, and why the rest cannot. */
import { DECIDING_ALONE } from "../../../core/deciding.ts";
import { text } from "../../../core/fields.ts";
import { useApp } from "../../../web/app-context.ts";
import { ActionButton, AskButton, LinkButton, Notice } from "../../../web/kit/index.ts";
import { whyNotChange } from "../rules.ts";
import { expenses } from "../schema.ts";
import { expensesApi } from "./api.ts";
import type { FoundCost } from "./cost.tsx";
import { EditCharge } from "./edit-charge.tsx";

export const useDecide = () => expensesApi.useAction("decide", "Decision saved");

interface ButtonsProps {
  found: FoundCost;
  decide: ReturnType<typeof useDecide>;
}

export function CostButtons({ found, decide }: ButtonsProps) {
  const { cost, whyNotDecide, whyNotCancel, whyNotUndoPayBack } = found;
  const { can, person } = useApp();
  const cancel = expensesApi.useAction("cancel", "Expense canceled");
  const undo = expensesApi.useAction("undoPayBack", "Reimbursement undone");

  const { id, version } = cost;
  const seen = { id, version };
  const isOffice = can(expenses, "office");
  const isClosed = cost.state === "declined" || cost.state === "cancelled";
  const mayChange = isOffice && whyNotChange(cost, cost.isBilled) === null;
  return (
    <>
      {whyNotDecide === null && (
        <>
          <ActionButton look="main" action={decide} input={{ ...seen, approve: true, answer: "" }}>
            Approve
          </ActionButton>
          <AskButton
            label="Decline"
            shape={{ answer: text("Reason", { max: 500 }) }}
            also={{ ...seen, approve: false }}
            action={decide}
            submit="Decline"
            danger
          />
        </>
      )}
      {isClosed && cost.personId === person.id && (
        <LinkButton to={`expenses/new?copy=${id}`} look="main">
          Submit again
        </LinkButton>
      )}
      {mayChange && <EditCharge cost={cost} />}
      {isOffice && cost.paidBackOn && whyNotUndoPayBack === null && (
        <AskButton
          label="Undo reimbursement"
          shape={{ reason: text("What went wrong?", { max: 300 }) }}
          also={seen}
          action={undo}
          submit="Undo reimbursement"
        />
      )}
      {whyNotCancel === null && (
        <AskButton
          label="Cancel this expense"
          shape={{ reason: text("Why cancel it?", { max: 300 }) }}
          also={seen}
          action={cancel}
          submit="Cancel this expense"
          cancelLabel="Keep the expense"
          danger
        />
      )}
    </>
  );
}

/** One notice at most: where it is decided, or why it can no longer be cancelled. */
export function CostNotice(found: FoundCost) {
  const { cost, requestIn, isAlone, whyNotDecide, whyNotCancel, whyNotUndoPayBack } = found;
  const { can, isOn, person } = useApp();
  const isOffice = can(expenses, "office");
  if (cost.state === "approved") {
    const reasons = [whyNotCancel, whyNotUndoPayBack].filter(Boolean);
    return reasons.length > 0 && <Notice tone="neutral">{reasons.join(" ")}</Notice>;
  }
  if (cost.state !== "waiting") return null;
  if (whyNotDecide) {
    const mayDecideThere = isOffice && cost.personId !== person.id;
    const action = requestIn && (
      <LinkButton to="approvals" look={mayDecideThere ? "main" : "plain"}>
        Open Approvals
      </LinkButton>
    );
    return (
      <Notice tone="neutral" action={action}>
        {whyNotDecide}
      </Notice>
    );
  }
  if (isAlone) return <Notice tone="warn">{DECIDING_ALONE}</Notice>;
  return (
    <Notice tone="neutral">
      {isOn("approvals")
        ? "This came in while Approvals was off, so you can decide here."
        : "Approvals is off, so you can decide here."}
    </Notice>
  );
}
