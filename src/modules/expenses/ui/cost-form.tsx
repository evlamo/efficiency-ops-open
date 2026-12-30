import { useEffect, useState } from "react";
import { formatMoney } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import { Form, LinkButton, Loaded, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { type Cost, costInput } from "../schema.ts";
import { expensesApi } from "./api.ts";

export function CostForm({ params }: PageProps) {
  const copyOf = params.get("copy");
  return (
    <Page
      title={copyOf ? "Submit again" : "New expense"}
      back={{ to: "expenses", label: "Expenses" }}
      narrow
    >
      {copyOf ? <Copy id={copyOf} /> : <NewCost start={{ jobId: params.get("job") }} />}
    </Page>
  );
}

/** Costs cannot be edited, so a declined one is handed in again with something changed. */
function Copy({ id }: { id: string }) {
  const reading = expensesApi.useQuery("cost", { id });
  return (
    <Loaded from={reading}>
      {({ cost, receipt }) => <NewCost start={{ ...cost, receipt }} />}
    </Loaded>
  );
}

interface ChargeCheckProps {
  jobId: string | null;
  onAnswer(mayCharge: boolean): void;
}

/** Shows nothing. Asks about the job that is picked, so the form only offers what can be billed. */
function ChargeCheck({ jobId, onAnswer }: ChargeCheckProps) {
  const { data = false } = expensesApi.useQuery("mayCharge", { jobId });
  useEffect(() => onAnswer(data), [data, onAnswer]);
  return null;
}

function NewCost({ start }: { start: Partial<Cost> & { receipt?: string } }) {
  const { today, company } = useApp();
  const add = expensesApi.useAction("add", "Expense added");
  const reading = expensesApi.useQuery("mine", {});
  // A copy of a charged cost starts with the box, or its tick would be lost before the answer comes.
  const [mayCharge, setMayCharge] = useState(start.charge ?? false);
  const { charge, ...withoutCharge } = costInput;
  const shape = mayCharge ? { ...withoutCharge, charge } : withoutCharge;
  return (
    <Loaded from={reading}>
      {({ limitCents }) => {
        const limit = formatMoney(limitCents, company.currency);
        const hint = `Including tax, as on the receipt. Amounts above ${limit} need approval.`;
        return (
          <Form
            shape={{ ...shape, amountCents: { ...costInput.amountCents, hint } }}
            start={{ day: today, ...start }}
            action={add}
            also={mayCharge ? {} : { charge: false }}
            summary={({ jobId }) => (
              <ChargeCheck jobId={jobId ? String(jobId) : null} onAnswer={setMayCharge} />
            )}
            submit="Add expense"
            cancel={<LinkButton to="expenses">Cancel</LinkButton>}
            onDone={({ id }) => goInstead(`expenses/${id}`)}
          />
        );
      }}
    </Loaded>
  );
}
