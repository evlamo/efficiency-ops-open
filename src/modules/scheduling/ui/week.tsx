import { addDays, type Day, formatDay, formatTime } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Badge,
  Card,
  Empty,
  LinkButton,
  Loaded,
  Page,
  Row,
  Rows,
  Section,
  Tabs,
  useDayText,
  whole,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { touchesDay } from "../rules.ts";
import { STATES } from "../schema.ts";
import { dayIn, type FoundVisit, schedulingApi } from "./api.ts";
import { Steps } from "./steps.tsx";
import "./week.css";

type FoundWeek = NonNullable<ReturnType<typeof schedulingApi.useQuery<"week">>["data"]>;

const addressOf = (day: Day) => `scheduling?on=${day}`;

/** "Tue 29", short enough for seven next to each other on a phone. */
const shortDay = (day: Day) => `${formatDay(day).slice(0, 3)} ${Number(day.slice(-2))}`;

export function WeekPage({ params }: PageProps) {
  const { today } = useApp();
  const chosen = dayIn(params, today);
  const reading = schedulingApi.useQuery("week", { of: chosen });
  return (
    <Page
      title="Scheduling"
      actions={
        <LinkButton to="scheduling/new" look="main">
          Book a visit
        </LinkButton>
      }
    >
      <Steps
        by="week"
        previous={addressOf(addDays(chosen, -7))}
        now={chosen === today ? undefined : addressOf(today)}
        next={addressOf(addDays(chosen, 7))}
      />
      <Loaded from={reading}>{(week) => <Week {...week} chosen={chosen} />}</Loaded>
      <JobsWithoutDate />
    </Page>
  );
}

function Week({ monday, people, visits, chosen }: FoundWeek & { chosen: Day }) {
  const { company, today } = useApp();
  const dayText = useDayText();
  const days = [0, 1, 2, 3, 4, 5, 6].map((count) => addDays(monday, count));
  const title = `${dayText(monday)} to ${dayText(addDays(monday, 6))}`;
  if (visits.length === 0) {
    return (
      <Section title={title}>
        <Empty>No visits this week. Press Book a visit to add one.</Empty>
      </Section>
    );
  }

  const lookOf = (day: Day) => (day === chosen ? undefined : "other-day");
  // An overnight visit is on both of its days, so nobody looks free while they work.
  const visitsOf = (personId: string, day: Day) =>
    visits.filter(
      (visit) => visit.personId === personId && touchesDay(visit, day, company.timeZone),
    );
  return (
    <Section title={title}>
      <div className="week-days">
        <Tabs
          label="Day"
          tabs={days.map((day) => ({
            to: addressOf(day),
            name: day === today ? `Today ${Number(day.slice(-2))}` : shortDay(day),
          }))}
          current={addressOf(chosen)}
        />
      </div>
      <Card>
        <table className="table week">
          <thead>
            <tr>
              <th scope="col">Who</th>
              {days.map((day) => (
                <th key={day} scope="col" className={lookOf(day)}>
                  {shortDay(day)} {day === today && <Badge tone="info">Today</Badge>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map(({ id, name }) => (
              <tr key={id}>
                <th scope="row">{name}</th>
                {days.map((day) => (
                  <td key={day} className={lookOf(day)}>
                    <Visits of={visitsOf(id, day)} on={day} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </Section>
  );
}

function Visits({ of, on }: { of: readonly FoundVisit[]; on: Day }) {
  if (of.length === 0) return <span className="none soft small">No visits</span>;
  return (
    <ul className="visits">
      {of.map((visit) => (
        <li key={visit.id}>
          <a href={hrefTo(`scheduling/${visit.id}`)}>
            <strong>
              {visit.day === on && <>{whole(formatTime(visit.start))} </>}
              <span className="whole">
                {`${visit.day === on ? "to" : "Until"} ${formatTime(visit.end)}`}
              </span>
            </strong>
            <span className="soft">{whole(visit.job.title)}</span>
          </a>
          {visit.state === "finished" && <Badge tone="good">{STATES.finished}</Badge>}
        </li>
      ))}
    </ul>
  );
}

function JobsWithoutDate() {
  const reading = schedulingApi.useQuery("waiting", {});
  return (
    <Section title="Not scheduled yet">
      <Loaded from={reading}>
        {(jobs) =>
          jobs.length === 0 ? (
            <Empty>Every open job has a visit.</Empty>
          ) : (
            <Rows of={jobs} keyOf={({ id }) => id}>
              {({ id, number, title, customerName }) => (
                <Row
                  to={`scheduling/new?job=${id}`}
                  title={title}
                  about={`${number}, ${customerName}`}
                />
              )}
            </Rows>
          )
        }
      </Loaded>
    </Section>
  );
}
