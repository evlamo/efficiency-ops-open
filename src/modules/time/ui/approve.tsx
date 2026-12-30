import { useState } from "react";
import { DECIDING_ALONE } from "../../../core/deciding.ts";
import { flag } from "../../../core/fields.ts";
import { formatMoney } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  Badge,
  Empty,
  FieldControl,
  Loaded,
  Notice,
  ProblemNotice,
  Row,
  Rows,
  Section,
  useDayText,
  whole,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import { fixedPriceText, hoursOf, hoursText } from "../rules.ts";
import { timeApi } from "./api.ts";
import { TimePage } from "./time-page.tsx";
import "./approve.css";

const CHARGE = flag("Charge");

type Group = NonNullable<ReturnType<typeof timeApi.useQuery<"waiting">>["data"]>[number];
type Entry = Group["entries"][number];

const mayApprove = ({ whyNotApprove }: Entry) => whyNotApprove === null;

export function ApprovePage() {
  const reading = timeApi.useQuery("waiting", {});
  return (
    <TimePage tab="time/approve">
      <Loaded from={reading}>
        {(groups) => {
          const forMe = groups.filter(({ entries }) => entries.some(mayApprove));
          const forOthers = groups.filter(({ entries }) => !entries.some(mayApprove));
          if (groups.length === 0) {
            return <Empty>No hours to approve. They show up here when people log them.</Empty>;
          }
          return [...forMe, ...forOthers].map((group) => (
            <PersonWeek key={`${group.personId} ${group.from}`} {...group} />
          ));
        }}
      </Loaded>
    </TimePage>
  );
}

function PersonWeek({ personName, from, entries, rateCents }: Group) {
  const dayText = useDayText();
  const { currency } = useApp().company;
  const approve = timeApi.useAction("approve", "Hours approved");
  const [charges, setCharges] = useState<Record<string, boolean>>({});
  const ready = entries
    .filter(mayApprove)
    .map((entry) => ({ ...entry, charge: charges[entry.id] ?? entry.charge }));
  return (
    <Section title={`${personName}, week of ${dayText(from)}`}>
      <Rows of={entries} keyOf={({ id }) => id}>
        {(entry) => (
          <Row
            title={<a href={hrefTo(`time/${entry.id}`)}>{whole(entry.jobLabel)}</a>}
            about={<About {...entry} />}
            state={
              (entry.fixedPrice || mayApprove(entry)) && (
                <Charge
                  entry={entry}
                  value={charges[entry.id] ?? entry.charge}
                  onChange={(charge) => setCharges({ ...charges, [entry.id]: charge })}
                />
              )
            }
            end={<span className="approve-hours">{hoursText(entry.hours)}</span>}
          />
        )}
      </Rows>
      {ready.some(({ isAlone }) => isAlone) && <Notice tone="warn">{DECIDING_ALONE}</Notice>}
      <ProblemNotice of={[approve]} />
      {ready.some(({ charge, fixedPrice }) => charge && !fixedPrice) && rateCents > 0 && (
        <p className="small soft">
          Charged hours are billed at {formatMoney(rateCents, currency)} an hour.
        </p>
      )}
      {ready.length > 0 && (
        <div className="actions">
          <ActionButton
            action={approve}
            input={{
              entries: ready.map(({ id, version, charge }) => ({ id, version, charge })),
              rateCents,
            }}
          >
            Approve {hoursText(hoursOf(ready))}
            <span className="unseen"> for {personName}</span>
          </ActionButton>
        </div>
      )}
    </Section>
  );
}

function About({ day, note, whyNotApprove }: Entry) {
  const dayText = useDayText();
  return (
    <>
      {whole([dayText(day), note].filter(Boolean).join(". "))}
      {whyNotApprove && (
        <>
          <br />
          {whyNotApprove}
        </>
      )}
    </>
  );
}

interface ChargeProps {
  entry: Entry;
  value: boolean;
  onChange(charge: boolean): void;
}

function Charge({ entry, value, onChange }: ChargeProps) {
  if (entry.fixedPrice) return <Badge tone="neutral">{fixedPriceText(entry.hasQuote)}</Badge>;
  return (
    <FieldControl
      field={CHARGE}
      value={value}
      onChange={(charge) => onChange(charge === true)}
      wide={false}
    />
  );
}
