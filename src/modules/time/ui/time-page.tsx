/* The frame around the three lists. The office gets tabs, field workers only have their hours. */
import type { ReactNode } from "react";
import type { Day } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import { LinkButton, Page, Tabs } from "../../../web/kit/index.ts";
import { time } from "../schema.ts";
import { timeApi } from "./api.ts";

/** The list of hours. Bare "time" opens what this person has to do first. */
export const HOURS = "time?show=hours";

type Tab = "time/approve" | "time/unbilled" | typeof HOURS;

interface TimePageProps {
  tab: Tab;
  /** Whose hours the page is about, when that is someone else. */
  personId?: string;
  children: ReactNode;
}

export function TimePage({ tab, personId, children }: TimePageProps) {
  const { can, person } = useApp();
  const isOther = personId !== undefined && personId !== person.id;
  return (
    <Page
      title={time.name}
      actions={
        <LinkButton to={isOther ? `time/new?person=${personId}` : "time/new"} look="main">
          Log hours
        </LinkButton>
      }
    >
      {can(time, "approve") && <OfficeTabs current={tab} />}
      {children}
    </Page>
  );
}

function OfficeTabs({ current }: { current: Tab }) {
  const { data: groups = [] } = timeApi.useQuery("waiting", {});
  const waiting = groups.reduce((sum, { entries }) => sum + entries.length, 0);
  const tabs = [
    { to: "time/approve", name: "Approve", count: waiting },
    { to: "time/unbilled", name: "To bill" },
    { to: HOURS, name: "Hours" },
  ];
  return <Tabs label={time.name} tabs={tabs} current={current} />;
}

/** Address of one person's week. "of" is any day in it. */
export function weekPath(personId: string, of: Day): string {
  return `${HOURS}&${new URLSearchParams({ person: personId, of })}`;
}
