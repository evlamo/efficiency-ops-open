import { baseApi } from "../base-api.ts";
import {
  Card,
  Columns,
  Facts,
  HistoryOf,
  LinkButton,
  Loaded,
  Page,
  RelatedPanels,
  Row,
  Rows,
  Section,
} from "../kit/index.ts";
import type { PageProps } from "../screens.ts";
import { JobState } from "./job.tsx";

export function CustomerPage({ id }: PageProps) {
  const reading = baseApi.useQuery("customer", { id });
  return (
    <Loaded from={reading}>
      {({ customer, jobs, related }) => (
        <Page
          title={customer.name}
          back={{ to: "customers", label: "Customers" }}
          actions={<LinkButton to={`customers/${id}/edit`}>Edit</LinkButton>}
        >
          <Columns side={<HistoryOf record={`customers/${id}`} />}>
            <Card>
              <Facts
                of={{
                  "Contact person": customer.contact,
                  Email: customer.email && (
                    <a href={`mailto:${customer.email}`}>{customer.email}</a>
                  ),
                  Phone: customer.phone && <a href={`tel:${customer.phone}`}>{customer.phone}</a>,
                  Address: customer.address,
                  Notes: customer.notes,
                }}
              />
            </Card>
            <Section
              title="Jobs"
              action={
                <LinkButton to={`jobs/new?customer=${id}`} look="quiet">
                  Add a job
                </LinkButton>
              }
            >
              {jobs.length > 0 ? (
                <Rows of={jobs} keyOf={(job) => job.id}>
                  {(job) => (
                    <Row
                      to={`jobs/${job.id}`}
                      title={job.title}
                      about={job.number}
                      state={<JobState state={job.state} />}
                    />
                  )}
                </Rows>
              ) : (
                <p className="soft">No jobs yet.</p>
              )}
            </Section>
            <RelatedPanels parts={related} />
          </Columns>
        </Page>
      )}
    </Loaded>
  );
}
