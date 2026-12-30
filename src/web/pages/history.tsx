import { addDays, type Day } from "../../core/days.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { HistoryRows, Loaded, Page, Section, useDayText, useMomentParts } from "../kit/index.ts";

/** People are edited on the settings page and have no page of their own. */
const pathOf = ({ ref }: { ref: string }) => (ref.startsWith("people/") ? "settings/people" : ref);

export function HistoryPage() {
  const { today } = useApp();
  const dayText = useDayText();
  const partsOf = useMomentParts();
  const reading = baseApi.useQuery("history", { ref: null });
  const nameOf = (day: Day) => {
    if (day === today) return "Today";
    return day === addDays(today, -1) ? "Yesterday" : dayText(day);
  };
  return (
    <Page title="History" about="The last 300 changes. No one can edit or remove them.">
      <Loaded from={reading}>
        {(entries) =>
          [...Map.groupBy(entries, ({ createdAt }) => partsOf(createdAt).day)].map(
            ([day, some]) => (
              <Section key={day} title={nameOf(day)}>
                <HistoryRows of={some} to={pathOf} timeOnly />
              </Section>
            ),
          )
        }
      </Loaded>
    </Page>
  );
}
