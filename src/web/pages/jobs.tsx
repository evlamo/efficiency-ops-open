import { base } from "../../core/base/schema.ts";
import { JOB_STATES } from "../../core/base/tables.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { Empty, LinkButton, Loaded, Page, Row, Rows, Tabs } from "../kit/index.ts";
import type { PageProps } from "../screens.ts";

export function JobsPage({ params }: PageProps) {
  const { can } = useApp();
  const show = params.get("show") ?? "open";
  const reading = baseApi.useQuery("jobs", {});
  const addJob = can(base, "jobs") && (
    <LinkButton to="jobs/new" look="main">
      Add a job
    </LinkButton>
  );
  return (
    <Page title="Jobs" actions={addJob}>
      <Loaded from={reading}>
        {(jobs) => {
          const shown = jobs.filter((job) => job.state === show);
          const tabs = Object.entries(JOB_STATES).map(([state, name]) => ({
            to: `jobs?show=${state}`,
            name,
            count: jobs.filter((job) => job.state === state).length,
          }));
          return (
            <>
              <Tabs label="Jobs by state" tabs={tabs} current={`jobs?show=${show}`} />
              {shown.length > 0 ? (
                <Rows of={shown} keyOf={(job) => job.id}>
                  {(job) => (
                    <Row
                      to={`jobs/${job.id}`}
                      title={job.title}
                      about={[job.number, job.customerName].filter(Boolean).join(", ")}
                    />
                  )}
                </Rows>
              ) : (
                <Empty>
                  {show === "open"
                    ? "No open jobs. A job is one piece of work for one customer."
                    : "No jobs like this yet."}
                </Empty>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
