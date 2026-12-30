import { base } from "../../core/base/schema.ts";
import { BILLING, JOB_STATES } from "../../core/base/tables.ts";
import type { Job } from "../../core/contract.ts";
import type { Tone } from "../../core/links.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import {
  ActionButton,
  AskButton,
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  LinkButton,
  Loaded,
  Page,
  ProblemNotice,
  RelatedPanels,
} from "../kit/index.ts";
import { hrefTo } from "../router.ts";
import type { PageProps } from "../screens.ts";

const TONES: Record<Job["state"], Tone> = { open: "info", done: "good", cancelled: "neutral" };

export function JobState({ state }: { state: Job["state"] }) {
  return <Badge tone={TONES[state]}>{JOB_STATES[state]}</Badge>;
}

const seen = ({ id, version }: Pick<Job, "id" | "version">) => ({ id, version });

export function JobPage({ id }: PageProps) {
  const { can } = useApp();
  const setState = baseApi.useAction("setJobState", "Job changed");
  const reading = baseApi.useQuery("job", { id });
  return (
    <Loaded from={reading}>
      {({ job, customer, source, related }) => (
        <Page
          title={job.title}
          back={{ to: "jobs", label: "Jobs" }}
          about={job.number}
          state={<JobState state={job.state} />}
          actions={
            can(base, "jobs") &&
            (job.state === "open" ? (
              <>
                <ActionButton look="main" action={setState} input={{ ...seen(job), state: "done" }}>
                  Mark as done
                </ActionButton>
                <LinkButton to={`jobs/${id}/edit`}>Edit</LinkButton>
                <AskButton
                  label="Cancel the job"
                  about="It moves to Canceled and no new work can be added. Everything already on it stays, and you can reopen it."
                  shape={{}}
                  also={{ ...seen(job), state: "cancelled" }}
                  action={setState}
                  submit="Cancel the job"
                  cancelLabel="Keep the job"
                  danger
                />
              </>
            ) : (
              <ActionButton action={setState} input={{ ...seen(job), state: "open" }}>
                Reopen
              </ActionButton>
            ))
          }
        >
          <ProblemNotice of={[setState]} />
          <Columns side={<HistoryOf record={`jobs/${id}`} />}>
            <Card>
              <Facts
                of={{
                  Customer: can(base, "customers") ? (
                    <a href={hrefTo(`customers/${customer.id}`)}>{customer.name}</a>
                  ) : (
                    customer.name
                  ),
                  "Contact person": customer.contact,
                  Phone: customer.phone && <a href={`tel:${customer.phone}`}>{customer.phone}</a>,
                  Address: customer.address,
                  Billing: can(base, "jobs") ? BILLING[job.billing] : "",
                  "Came from": source && <a href={hrefTo(source.ref)}>{source.title}</a>,
                  Notes: job.notes,
                }}
              />
            </Card>
            <RelatedPanels parts={related} />
          </Columns>
        </Page>
      )}
    </Loaded>
  );
}
