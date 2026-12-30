import { addDays, type Day } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  Badge,
  Empty,
  LinkButton,
  Loaded,
  Notice,
  Page,
  ProblemNotice,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { formatSlot, formatTimes, STATE_TONES } from "../rules.ts";
import { STATES } from "../schema.ts";
import { dayIn, type FoundVisit, schedulingApi } from "./api.ts";
import { LogHours } from "./log-hours.tsx";
import { Steps } from "./steps.tsx";
import { VisitFacts } from "./visit-facts.tsx";

const addressOf = (day: Day) => `scheduling/day?on=${day}`;

export function DayPage({ params }: PageProps) {
  const { today } = useApp();
  const dayText = useDayText();
  const day = dayIn(params, today);
  const reading = schedulingApi.useQuery("myDay", { day });
  return (
    <Page title="My day" about={dayText(day)} narrow>
      <Steps
        by="day"
        previous={addressOf(addDays(day, -1))}
        now={day === today ? undefined : addressOf(today)}
        next={addressOf(addDays(day, 1))}
      />
      <Loaded from={reading}>
        {({ visits, next }) => {
          if (visits.length > 0) {
            const current = visits.find(({ state }) => state === "booked");
            return visits.map((visit) => (
              <DayVisit key={visit.id} visit={visit} shownOn={day} isCurrent={visit === current} />
            ));
          }
          const toNext = next && (
            <LinkButton to={addressOf(next.day)}>Next visit: {formatSlot(next, today)}</LinkButton>
          );
          return (
            <Empty action={toNext}>
              {day === today ? "No visits today." : "No visits on this day."}
            </Empty>
          );
        }}
      </Loaded>
    </Page>
  );
}

interface DayVisitProps {
  visit: FoundVisit;
  shownOn: Day;
  /** The first one that is not finished. Only that one has the main button. */
  isCurrent: boolean;
}

function DayVisit({ visit, shownOn, isCurrent }: DayVisitProps) {
  const { id, version, day, state, job } = visit;
  const { today } = useApp();
  const dayText = useDayText();
  const finish = schedulingApi.useAction("finish", "Visit finished");
  const isBooked = state === "booked";
  const isOff = job.state === "cancelled";
  return (
    <Section
      title={day === shownOn ? formatTimes(visit) : formatSlot(visit, today)}
      action={<Badge tone={STATE_TONES[state]}>{STATES[state]}</Badge>}
    >
      {isBooked && job.state !== "open" && (
        <Notice tone="warn">This job is no longer open. Call the office before you go.</Notice>
      )}
      <VisitFacts visit={visit}>
        <ProblemNotice of={[finish]} />
        <div className="actions">
          {isBooked && !isOff && day <= today && (
            <ActionButton
              look={isCurrent ? "main" : "plain"}
              action={finish}
              input={{ id, version }}
            >
              Mark as finished
            </ActionButton>
          )}
          <LogHours visit={visit} />
        </div>
        {isBooked && !isOff && day > today && (
          <p className="soft small">You can mark it as finished on {dayText(day)}.</p>
        )}
      </VisitFacts>
    </Section>
  );
}
