import { jobInput } from "../../core/base/tables.ts";
import { baseApi } from "../base-api.ts";
import { Form, LinkButton, Loaded, Page } from "../kit/index.ts";
import { goInstead } from "../router.ts";
import type { PageProps } from "../screens.ts";

export function JobForm({ id, params }: PageProps) {
  return id ? <EditJob id={id} /> : <NewJob customerId={params.get("customer") ?? ""} />;
}

function NewJob({ customerId }: { customerId: string }) {
  const add = baseApi.useAction("addJob", "Job added");
  return (
    <Page title="Add a job" back={{ to: "jobs", label: "Jobs" }} narrow>
      <Form
        shape={jobInput}
        start={{ customerId }}
        action={add}
        submit="Add job"
        cancel={<LinkButton to="jobs">Cancel</LinkButton>}
        onDone={({ id }) => goInstead(`jobs/${id}`)}
      />
    </Page>
  );
}

function EditJob({ id }: { id: string }) {
  const save = baseApi.useAction("editJob", "Job saved");
  const reading = baseApi.useQuery("job", { id });
  return (
    <Loaded from={reading}>
      {({ job }) => (
        <Page title="Edit job" back={{ to: `jobs/${id}`, label: job.number }} narrow>
          <Form
            shape={jobInput}
            start={job}
            also={{ id, version: job.version }}
            action={save}
            submit="Save"
            cancel={<LinkButton to={`jobs/${id}`}>Cancel</LinkButton>}
            onDone={() => goInstead(`jobs/${id}`)}
          />
        </Page>
      )}
    </Loaded>
  );
}
