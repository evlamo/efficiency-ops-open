import { formatDay } from "../../../core/days.ts";
import { findProblems, type Infer } from "../../../core/fields.ts";
import { useToday } from "../../../web/app-context.ts";
import { Facts, Form, LinkButton, Loaded, Notice, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { cancelBy } from "../rules.ts";
import { contractInput } from "../schema.ts";
import { renewalsApi } from "./api.ts";

export function ContractForm({ id }: PageProps) {
  return id ? <EditContract id={id} /> : <NewContract />;
}

function NewContract() {
  const add = renewalsApi.useAction("add", "Contract added");
  return (
    <Page title="New contract" back={{ to: "renewals", label: "Renewals" }} narrow>
      <Form
        shape={contractInput}
        action={add}
        submit="Add contract"
        cancel={<LinkButton to="renewals">Cancel</LinkButton>}
        onDone={({ id }) => goInstead(`renewals/${id}`)}
        summary={(input) => <LastDayToCancel input={input} />}
      />
    </Page>
  );
}

function EditContract({ id }: { id: string }) {
  const save = renewalsApi.useAction("edit", "Contract saved");
  const reading = renewalsApi.useQuery("contract", { id });
  const page = `renewals/${id}`;
  return (
    <Loaded from={reading}>
      {({ contract }) => (
        <Page title="Edit contract" back={{ to: page, label: contract.name }} narrow>
          {contract.state === "cancelled" ? (
            <Notice tone="neutral" action={<LinkButton to={page}>Open contract</LinkButton>}>
              This contract is canceled. Undo the cancellation first.
            </Notice>
          ) : (
            <Form
              shape={contractInput}
              start={contract}
              also={{ id, version: contract.version }}
              action={save}
              submit="Save"
              cancel={<LinkButton to={page}>Go back</LinkButton>}
              onDone={() => goInstead(page)}
              summary={(input) => <LastDayToCancel input={input} />}
            />
          )}
        </Page>
      )}
    </Loaded>
  );
}

const { renewsOn, noticeDays } = contractInput;
const dates = { renewsOn, noticeDays };

/** Kept up to date while typing, and left out until both numbers make sense. */
function LastDayToCancel({ input }: { input: Record<string, unknown> }) {
  const today = useToday();
  if (Object.keys(findProblems(dates, input, today)).length > 0) return null;
  const lastDay = cancelBy(input as Infer<typeof dates>);
  return <Facts of={{ "Last day to cancel": <strong>{formatDay(lastDay, true)}</strong> }} />;
}
