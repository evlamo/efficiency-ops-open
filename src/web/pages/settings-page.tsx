import type { ReactNode } from "react";
import { Page, Tabs } from "../kit/index.ts";

const TABS = [
  { to: "settings/company", name: "Company" },
  { to: "settings/modules", name: "Modules" },
  { to: "settings/people", name: "People" },
  { to: "settings/costs", name: "What you pay now" },
];

interface SettingsPageProps {
  tab: "company" | "modules" | "people" | "costs";
  children: ReactNode;
}

export function SettingsPage({ tab, children }: SettingsPageProps) {
  return (
    <Page title="Settings" narrow>
      <Tabs label="Settings" tabs={TABS} current={`settings/${tab}`} />
      {children}
    </Page>
  );
}
