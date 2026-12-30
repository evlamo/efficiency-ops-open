import { text } from "../../../core/fields.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  AskButton,
  Badge,
  Columns,
  HistoryOf,
  LinkButton,
  Loaded,
  Notice,
  Page,
  ProblemNotice,
  useDayText,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { formatSlot, STATE_TONES } from "../rules.ts";
import { STATES, scheduling } from "../schema.ts";
import { type FoundVisit, schedulingApi } from "./api.ts";
import { CancelVisit } from "./cancel-visit.tsx";
import { LogHours } from "./log-hours.tsx";
import { VisitFacts } from "./visit-facts.tsx";

export function VisitPage({ id }: PageProps) {
  const reading = schedulingApi.useQuery("visit", { id });
  return <Loaded from={reading}>{(visit) => <Visit visit={visit} />}</Loaded>;
}

function Visit({ visit }: { visit: FoundVisit }) {
  const { id, version, day, state, job, personName } = visit;
  const { can, today } = useApp();
  const dayText = useDayText();
  const finish = schedulingApi.useAction("finish", "Visit finished");
  const reopen = schedulingApi.useAction("reopen", "Visit reopened");
  const isBooked = state === "booked";
  const isOffice = can(scheduling, "plan");
  const when = formatSlot(visit, today);
  const mayPlan = isOffice && job.state === "open";

  return (
    <Page
      title={job.title}
      back={
        isOffice
          ? { to: `scheduling?on=${day}`, label: "Scheduling" }
          : { to: `scheduling/day?on=${day}`, label: "My day" }
      }
      about={isOffice ? `${personName}, ${when}` : when}
      state={<Badge tone={STATE_TONES[state]}>{STATES[state]}</Badge>}
      actions={
        <>
          {isBooked && mayPlan && (
            <LinkButton to={`scheduling/${id}/edit`} look="main">
              Edit
            </LinkButton>
          )}
          {isBooked && job.state !== "cancelled" && day <= today && (
            <ActionButton look={mayPlan ? "plain" : "main"} action={finish} input={{ id, version }}>
              Mark as finished
            </ActionButton>
          )}
          <LogHours visit={visit} look="main" />
          {state === "finished" && mayPlan && (
            <AskButton
              label="Reopen"
              shape={{ reason: text("Why reopen it?", { max: 300 }) }}
              also={{ id, version }}
              action={reopen}
              submit="Reopen"
            />
          )}
          {state !== "finished" && mayPlan && (
            <LinkButton to={`scheduling/new?like=${id}`}>
              {isBooked ? "Book another person" : "Book again"}
            </LinkButton>
          )}
          {isBooked && isOffice && <CancelVisit visit={visit} />}
        </>
      }
    >
      <ProblemNotice of={[finish]} />
      {isBooked && job.state !== "open" && (
        <Notice tone="warn">
          {isOffice
            ? "This job is not open. Reopen it to change this visit, or cancel the visit."
            : "This job is no longer open. Call the office before you go."}
        </Notice>
      )}
      {isBooked && job.state !== "cancelled" && day > today && !isOffice && (
        <Notice tone="neutral">You can mark it as finished on {dayText(day)}.</Notice>
      )}
      <Columns side={<HistoryOf record={`scheduling/${id}`} />}>
        <VisitFacts visit={visit} isNamed />
      </Columns>
    </Page>
  );
}
