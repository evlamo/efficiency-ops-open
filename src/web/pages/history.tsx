import { useEffect, useState } from "react";
import { LINES } from "../../core/base/queries.ts";
import { addDays, type Day } from "../../core/days.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import {
  Button,
  HistoryRows,
  Loaded,
  Page,
  Section,
  useDayText,
  useMomentParts,
} from "../kit/index.ts";

/** People are edited on the settings page and have no page of their own. */
const pathOf = ({ ref }: { ref: string }) => (ref.startsWith("people/") ? "settings/people" : ref);

export function HistoryPage() {
  const { today } = useApp();
  const dayText = useDayText();
  const partsOf = useMomentParts();
  const [count, setCount] = useState(LINES);
  const reading = baseApi.useQuery("history", { ref: null, count });
  // What is there stays there while more is on its way, so the page does not jump to the top.
  const [shown, setShown] = useState(reading.data);
  useEffect(() => {
    if (reading.data) setShown(reading.data);
  }, [reading.data]);
  const nameOf = (day: Day) => {
    if (day === today) return "Today";
    return day === addDays(today, -1) ? "Yesterday" : dayText(day);
  };
  return (
    <Page
      title="History"
      about="Newest first. Older entries may leave out details. No one can edit or remove entries."
    >
      <Loaded from={{ ...reading, data: reading.data ?? shown }}>
        {(entries) => (
          <>
            {[...Map.groupBy(entries, ({ createdAt }) => partsOf(createdAt).day)].map(
              ([day, some]) => (
                <Section key={day} title={nameOf(day)}>
                  <HistoryRows of={some} to={pathOf} timeOnly />
                </Section>
              ),
            )}
            {entries.length === count && (
              <div>
                <Button onClick={() => setCount(count + LINES)}>Show older</Button>
              </div>
            )}
          </>
        )}
      </Loaded>
    </Page>
  );
}
