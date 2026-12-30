/* Changes the job of a cost and who pays for it. */
import { useEffect, useState } from "react";
import { Button, Dialog, Form } from "../../../web/kit/index.ts";
import { chargeInput } from "../schema.ts";
import { expensesApi } from "./api.ts";
import type { FoundCost } from "./cost.tsx";

const TITLE = "Edit the job and who pays";

export function EditCharge({ cost }: Pick<FoundCost, "cost">) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button aria-label={TITLE} onClick={() => setOpen(true)}>
        Edit
      </Button>
      {open && (
        <Dialog title={TITLE} onClose={close}>
          <ChargeForm cost={cost} close={close} />
        </Dialog>
      )}
    </>
  );
}

interface ChargeFormProps extends Pick<FoundCost, "cost"> {
  close(): void;
}

function ChargeForm({ cost, close }: ChargeFormProps) {
  const [hasJob, setHasJob] = useState(cost.jobId !== null);
  const setCharge = expensesApi.useAction("setCharge", "Expense saved");
  const { jobId, charge } = chargeInput;
  const { id, version } = cost;
  return (
    <Form
      shape={hasJob ? { jobId, charge } : { jobId }}
      start={cost}
      also={hasJob ? { id, version } : { id, version, charge: false }}
      action={setCharge}
      submit="Save"
      cancel={<Button onClick={close}>Cancel</Button>}
      onDone={close}
      summary={(input) => <JobCheck hasJob={Boolean(input.jobId)} onAnswer={setHasJob} />}
    />
  );
}

interface JobCheckProps {
  hasJob: boolean;
  onAnswer(hasJob: boolean): void;
}

/** Shows nothing. Without a job there is no customer to charge, so the form does not offer it. */
function JobCheck({ hasJob, onAnswer }: JobCheckProps) {
  useEffect(() => onAnswer(hasJob), [hasJob, onAnswer]);
  return null;
}
