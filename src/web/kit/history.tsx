import { baseApi } from "../base-api.ts";
import { useDayText, useMomentParts } from "./dates.ts";
import { Loaded } from "./feedback.tsx";
import { Section } from "./page.tsx";
import { Row, Rows } from "./rows.tsx";

interface Entry {
  id: string;
  text: string;
  personName: string;
  createdAt: string;
  /** The record it is about, for a list of several. */
  about?: string;
}

interface HistoryRowsProps<E extends Entry> {
  of: readonly E[];
  /** Where an entry leads. Without it the entries are only read. */
  to?: (entry: E) => string;
  /** For a list that already says which day it is about. */
  timeOnly?: boolean;
}

/** What was done, by whom and when. The same on a record and on the History page. */
export function HistoryRows<E extends Entry>({ of, to, timeOnly }: HistoryRowsProps<E>) {
  const dayText = useDayText();
  const partsOf = useMomentParts();
  return (
    <div className="history">
      <Rows of={of} keyOf={(entry) => entry.id}>
        {(entry) => {
          const { day, time } = partsOf(entry.createdAt);
          const when = timeOnly ? time : `${dayText(day)}, ${time}`;
          const who = entry.about ? `${entry.about}, by ${entry.personName}` : entry.personName;
          return <Row to={to?.(entry)} title={entry.text} about={`${who}, ${when}`} />;
        }}
      </Rows>
    </div>
  );
}

/** Who did what to one record, newest first. */
export function HistoryOf({ record }: { record: string }) {
  const history = baseApi.useQuery("history", { ref: record });
  return (
    <Section title="History">
      <Loaded from={history}>{(entries) => <HistoryRows of={entries} />}</Loaded>
    </Section>
  );
}
