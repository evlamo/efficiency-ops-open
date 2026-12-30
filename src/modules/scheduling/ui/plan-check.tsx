/* What to know before saving a visit: when it really ends, and what else that person has. */
import { type Day, formatTime, isDay, isTime, timeRepeats } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import { Loaded, Row, Rows, Section, useDayText } from "../../../web/kit/index.ts";
import { endDay, formatSlot, formatTimes, type Slot } from "../rules.ts";
import { schedulingApi } from "./api.ts";

interface PlanCheckProps {
  /** The form as it is typed so far. */
  input: Record<string, unknown>;
  /** The visit that is being moved, which is not in its own way. */
  movingId?: string;
}

export function PlanCheck({ input, movingId }: PlanCheckProps) {
  const [personId, day, start, end] = [input.personId, input.day, input.start, input.end].map(
    String,
  ) as [string, string, string, string];
  if (!isDay(day)) return null;
  return (
    <>
      {isTime(start) && isTime(end) && (
        <>
          <EndsNextDay slot={{ day, start, end }} />
          <ComesTwice slot={{ day, start, end }} />
        </>
      )}
      {personId && <OtherVisits {...{ personId, day, movingId }} />}
    </>
  );
}

/** Equal times are refused, so they are not an overnight visit. */
function EndsNextDay({ slot }: { slot: Slot }) {
  const dayText = useDayText();
  if (slot.end >= slot.start) return null;
  return (
    <p>
      Ends the next day, {dayText(endDay(slot))}, {formatTime(slot.end)}.
    </p>
  );
}

/** In fall one hour comes twice, and a clock cannot say which of the two is meant. */
function ComesTwice({ slot }: { slot: Slot }) {
  const { timeZone } = useApp().company;
  const ends = [
    [slot.day, slot.start],
    [endDay(slot), slot.end],
  ] as const;
  const times = ends.filter((at) => timeRepeats(...at, timeZone)).map(([, at]) => formatTime(at));
  if (times.length === 0) return null;
  const [come, mean] = times.length > 1 ? ["come", "Each means"] : ["comes", "It means"];
  return (
    <p>
      The clocks go back that night, so {times.join(" and ")} {come} twice. {mean} the first time.
    </p>
  );
}

function OtherVisits(props: { personId: string; day: Day; movingId?: string }) {
  const { personId, day, movingId } = props;
  const { today } = useApp();
  const dayText = useDayText();
  const reading = schedulingApi.useQuery("personDay", { personId, day });
  return (
    <Section title={`Other visits on ${dayText(day)}`}>
      <Loaded from={reading}>
        {(visits) => {
          const others = visits.filter(({ id }) => id !== movingId);
          if (others.length === 0) return <p className="soft">None that day.</p>;
          return (
            <Rows of={others} keyOf={({ id }) => id}>
              {(visit) => (
                <Row
                  title={visit.day === day ? formatTimes(visit) : formatSlot(visit, today)}
                  about={visit.job.title}
                />
              )}
            </Rows>
          );
        }}
      </Loaded>
    </Section>
  );
}
