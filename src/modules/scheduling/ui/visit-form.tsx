/* Books a visit, or moves one. */
import { useApp } from "../../../web/app-context.ts";
import { baseApi } from "../../../web/base-api.ts";
import { Empty, Form, LinkButton, Loaded, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { CLOSED } from "../rules.ts";
import { planInput, scheduling, type Visit, visitInput } from "../schema.ts";
import { schedulingApi } from "./api.ts";
import { PlanCheck } from "./plan-check.tsx";
import "./visit-form.css";

export function VisitForm({ id, params }: PageProps) {
  const { can, today } = useApp();
  const like = params.get("like");
  if (!can(scheduling, "plan")) return <OfficeOnly />;
  if (id) return <MoveVisit id={id} />;
  // The keys start a new form when only the end of the address changes.
  if (like) return <BookLike key={like} id={like} />;
  const jobId = params.get("job") ?? "";
  return <BookVisit key={jobId} start={{ jobId, day: today }} />;
}

function OfficeOnly() {
  return (
    <Page title="Book a visit" narrow>
      <Empty action={<LinkButton to="scheduling/day">Open My day</LinkButton>}>
        Only the office can book and change visits.
      </Empty>
    </Page>
  );
}

/** Another person for the same work, or the same visit again after it was cancelled. */
function BookLike({ id }: { id: string }) {
  const { today } = useApp();
  const reading = schedulingApi.useQuery("visit", { id });
  return (
    <Loaded from={reading}>
      {({ jobId, personId, day, start, end, note, state }) => {
        const isPast = day < today;
        const sameDay = isPast ? today : day;
        const samePerson = state === "cancelled" ? personId : "";
        return (
          <BookVisit start={{ jobId, personId: samePerson, day: sameDay, start, end, note }} />
        );
      }}
    </Loaded>
  );
}

function BookVisit({ start }: { start: Partial<Visit> }) {
  const book = schedulingApi.useAction("book", "Visit booked");
  const openJobs = baseApi.useQuery("choices", { kind: "jobs", keep: null });
  const addJob = (
    <LinkButton to="jobs/new" look="main">
      Add a job
    </LinkButton>
  );
  return (
    <Page title="Book a visit" back={{ to: "scheduling", label: "Scheduling" }} narrow>
      <Loaded from={openJobs}>
        {(jobs) =>
          jobs.length === 0 ? (
            <Empty action={addJob}>There are no open jobs. Add a job first.</Empty>
          ) : (
            <div className="book-visit">
              <Form
                shape={visitInput}
                start={start}
                action={book}
                submit="Book a visit"
                cancel={<LinkButton to="scheduling">Cancel</LinkButton>}
                onDone={({ id }) => goInstead(`scheduling/${id}`)}
                summary={(input) => <PlanCheck input={input} />}
              />
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}

function MoveVisit({ id }: { id: string }) {
  const move = schedulingApi.useAction("move", "Visit saved");
  const reading = schedulingApi.useQuery("visit", { id });
  const visitPage = `scheduling/${id}`;
  return (
    <Loaded from={reading}>
      {(visit) => (
        <Page
          title="Edit visit"
          back={{ to: visitPage, label: visit.job.title }}
          about={`${visit.job.number}, ${visit.customer.name}`}
          narrow
        >
          {visit.state === "booked" && visit.job.state === "open" ? (
            <Form
              shape={planInput}
              start={visit}
              also={{ id, version: visit.version }}
              action={move}
              submit="Save"
              cancel={<LinkButton to={visitPage}>Cancel</LinkButton>}
              onDone={() => goInstead(visitPage)}
              summary={(input) => <PlanCheck input={input} movingId={id} />}
            />
          ) : (
            <Empty action={<LinkButton to={visitPage}>Open the visit</LinkButton>}>
              {visit.state === "booked"
                ? "This job is not open. Reopen it to change this visit."
                : CLOSED[visit.state]}
            </Empty>
          )}
        </Page>
      )}
    </Loaded>
  );
}
