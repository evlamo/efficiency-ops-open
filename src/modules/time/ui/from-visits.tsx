/* Offers the hours of a day's visits, so nobody has to type them. Shows nothing when there are none. */
import { isDay } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import { Button, Row, Rows, Section } from "../../../web/kit/index.ts";
import { hoursText } from "../rules.ts";
import { timeApi } from "./api.ts";

interface FromVisitsProps {
  day: string;
  personId: string;
  onPick(visit: { jobId: string; hours: number }): void;
}

export function FromVisits(props: FromVisitsProps) {
  const { isOn } = useApp();
  if (!isOn("scheduling") || !isDay(props.day) || !props.personId) return null;
  return <Visits {...props} />;
}

function Visits({ day, personId, onPick }: FromVisitsProps) {
  const { person } = useApp();
  const { data = [] } = timeApi.useQuery("suggestions", { day, personId });
  if (data.length === 0) return null;
  return (
    <Section title={personId === person.id ? "From your visits" : "From their visits"}>
      <Rows of={data} keyOf={({ jobId }) => jobId}>
        {({ jobId, jobLabel, hours }) => (
          <Row
            title={jobLabel}
            about={hoursText(hours)}
            state={
              <Button
                aria-label={`Use ${hoursText(hours)} on ${jobLabel}`}
                onClick={() => onPick({ jobId, hours })}
              >
                Use
              </Button>
            }
          />
        )}
      </Rows>
    </Section>
  );
}
