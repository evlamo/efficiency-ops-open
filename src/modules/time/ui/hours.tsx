import { addDays, isDay, weekStart } from "../../../core/days.ts";
import { ref } from "../../../core/fields.ts";
import { sum } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Badge,
  Empty,
  FieldControl,
  LinkButton,
  Loaded,
  Row,
  Rows,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import { go } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { hoursText } from "../rules.ts";
import { time } from "../schema.ts";
import { timeApi } from "./api.ts";
import { HOURS, TimePage, weekPath } from "./time-page.tsx";

const WHOSE = ref("Whose hours", "people");

type Week = NonNullable<ReturnType<typeof timeApi.useQuery<"week">>["data"]>;
type Entry = Week["sentBack"][number];

export function HoursPage({ params }: PageProps) {
  const { can, person, today } = useApp();
  const dayText = useDayText();
  const asked = params.get("of") ?? today;
  const of = isDay(asked) ? asked : today;
  const personId = params.get("person") || person.id;
  const isMine = personId === person.id;
  const reading = timeApi.useQuery("week", { of, personId });
  const sentBack = reading.data?.sentBack ?? [];
  const from = weekStart(of);
  return (
    <TimePage tab={HOURS} personId={personId}>
      {can(time, "approve") && (
        <div className="fields">
          <FieldControl
            field={WHOSE}
            value={personId}
            onChange={(id) => go(weekPath(String(id), of))}
          />
        </div>
      )}
      {sentBack.length > 0 && (
        <Section title="Sent back">
          <Rows of={sentBack} keyOf={({ id }) => id}>
            {(entry) => (
              <Row
                to={`time/${entry.id}`}
                title={entry.jobLabel}
                about={`${dayText(entry.day)}. ${entry.reason}`}
                state={<Badge tone={entry.status.tone}>{entry.status.state}</Badge>}
                end={hoursText(entry.hours)}
              />
            )}
          </Rows>
        </Section>
      )}
      <Section
        title={`Week of ${dayText(from)}`}
        action={
          <span className="actions">
            <LinkButton to={weekPath(personId, addDays(from, -7))} look="quiet">
              Previous<span className="unseen"> week</span>
            </LinkButton>
            {from < weekStart(today) && (
              <LinkButton to={weekPath(personId, addDays(from, 7))} look="quiet">
                Next<span className="unseen"> week</span>
              </LinkButton>
            )}
          </span>
        }
      >
        <Loaded from={reading}>{(week) => <Days week={week} isMine={isMine} />}</Loaded>
      </Section>
    </TimePage>
  );
}

const isNotSentBack = ({ state }: Entry) => state !== "sentBack";
const totalOf = (entries: Entry[]) => sum(entries.map(({ hours }) => hours));

function Days({ week, isMine }: { week: Week; isMine: boolean }) {
  const dayText = useDayText();
  // What was sent back is under "Sent back", and counts again once it is corrected.
  const days = week.days
    .map(({ day, entries }) => ({ day, entries: entries.filter(isNotSentBack) }))
    .filter(({ entries }) => entries.length > 0)
    .reverse();
  if (days.length === 0) {
    const hasMore = week.days.some(({ entries }) => entries.length > 0);
    if (hasMore) return <Empty>No other hours this week.</Empty>;
    return <Empty>No hours this week.{isMine && " Press Log hours to add some."}</Empty>;
  }
  return (
    <div className="stack">
      <p className="soft">{hoursText(totalOf(days.flatMap(({ entries }) => entries)))} in total</p>
      {days.map(({ day, entries }) => (
        <Section
          key={day}
          title={dayText(day)}
          action={<span className="soft number">{hoursText(totalOf(entries))}</span>}
        >
          <Entries of={entries} />
        </Section>
      ))}
    </div>
  );
}

function Entries({ of }: { of: Entry[] }) {
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(entry) => (
        <Row
          to={`time/${entry.id}`}
          title={entry.jobLabel}
          about={entry.note}
          state={<Badge tone={entry.status.tone}>{entry.status.state}</Badge>}
          end={hoursText(entry.hours)}
        />
      )}
    </Rows>
  );
}
