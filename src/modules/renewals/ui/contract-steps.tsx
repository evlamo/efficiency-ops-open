/* What can be done with a contract right now, the main choice first. */
import { formatDay } from "../../../core/days.ts";
import { money } from "../../../core/fields.ts";
import { AskButton, LinkButton } from "../../../web/kit/index.ts";
import { cancelInput, undoInput } from "../schema.ts";
import { renewalsApi } from "./api.ts";
import type { FoundContract } from "./contract.tsx";

const keepInput = { costCents: money("New cost per term") };

export function ContractSteps({ contract, nextRenewsOn, endIfCancelled, lateNote }: FoundContract) {
  const { id, version, costCents } = contract;
  const keep = renewalsApi.useAction("keep", "Kept");
  const cancel = renewalsApi.useAction("cancel", "Marked as canceled");
  const undo = renewalsApi.useAction("undoCancel", "Contract active again");

  if (contract.state === "cancelled") {
    return (
      <AskButton
        label="Undo cancellation"
        shape={undoInput}
        also={{ id, version }}
        action={undo}
        submit="Undo cancellation"
      />
    );
  }
  return (
    <>
      {nextRenewsOn && (
        <AskButton
          label="Keep"
          title={`Keep ${contract.name}`}
          look="main"
          about={`This keeps it until ${formatDay(nextRenewsOn, true)}.`}
          shape={keepInput}
          start={{ costCents }}
          also={{ id, version }}
          action={keep}
          submit="Keep"
          cancelLabel="Go back"
        />
      )}
      <LinkButton to={`renewals/${id}/edit`}>Edit</LinkButton>
      <AskButton
        label="Mark as canceled"
        about={
          <>{lateNote} This does not cancel the contract for you. Contact the company first.</>
        }
        shape={cancelInput}
        start={{ endsOn: endIfCancelled }}
        also={{ id, version }}
        action={cancel}
        submit="Mark as canceled"
        cancelLabel="Go back"
        danger
      />
    </>
  );
}
