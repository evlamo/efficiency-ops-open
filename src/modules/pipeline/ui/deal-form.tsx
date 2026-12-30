import { choice } from "../../../core/fields.ts";
import { useApp } from "../../../web/app-context.ts";
import { Form, LinkButton, Loaded, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { dealInput } from "../schema.ts";
import { pipelineApi } from "./api.ts";

export function DealForm({ id, params }: PageProps) {
  return id ? <EditDeal id={id} /> : <NewDeal customerId={params.get("customer") ?? ""} />;
}

/** The form offers only people who can open deals. */
function useDealShape() {
  const reading = pipelineApi.useQuery("caretakers", {});
  const names = (reading.data ?? []).map(({ id, name }) => [id, name] as const);
  const options: Record<string, string> = { "": "Pick one", ...Object.fromEntries(names) };
  const shape = { ...dealInput, ownerId: choice(dealInput.ownerId.label, options, "") };
  return { reading, shape };
}

function NewDeal({ customerId }: { customerId: string }) {
  const { person } = useApp();
  const add = pipelineApi.useAction("addDeal", "Deal added");
  const { reading, shape } = useDealShape();
  return (
    <Page title="New deal" back={{ to: "pipeline", label: "Pipeline" }} narrow>
      <Loaded from={reading}>
        {() => (
          <Form
            shape={shape}
            start={{ customerId, ownerId: person.id }}
            action={add}
            submit="Add deal"
            cancel={<LinkButton to="pipeline">Cancel</LinkButton>}
            onDone={({ id }) => goInstead(`pipeline/${id}`)}
          />
        )}
      </Loaded>
    </Page>
  );
}

function EditDeal({ id }: { id: string }) {
  const save = pipelineApi.useAction("editDeal", "Deal saved");
  const reading = pipelineApi.useQuery("deal", { id });
  const { reading: caretakers, shape } = useDealShape();
  return (
    <Loaded from={reading}>
      {({ deal }) => (
        <Page title="Edit deal" back={{ to: `pipeline/${id}`, label: deal.title }} narrow>
          <Loaded from={caretakers}>
            {(people) => {
              const isThere = people.some((person) => person.id === deal.ownerId);
              return (
                <Form
                  shape={shape}
                  start={isThere ? deal : { ...deal, ownerId: "" }}
                  also={{ id, version: deal.version }}
                  action={save}
                  submit="Save"
                  cancel={<LinkButton to={`pipeline/${id}`}>Cancel</LinkButton>}
                  onDone={() => goInstead(`pipeline/${id}`)}
                />
              );
            }}
          </Loaded>
        </Page>
      )}
    </Loaded>
  );
}
