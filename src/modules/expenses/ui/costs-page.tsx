/* The frame around the lists. The office gets tabs, field workers only have their own costs. */
import type { ReactNode } from "react";
import { useApp } from "../../../web/app-context.ts";
import { LinkButton, Page, Tabs } from "../../../web/kit/index.ts";
import { expenses } from "../schema.ts";
import { expensesApi } from "./api.ts";

type Tab = "expenses?show=all" | "expenses/payback" | "expenses?show=mine";

export function CostsFrame({ tab, children }: { tab: Tab; children: ReactNode }) {
  const { can } = useApp();
  return (
    <Page
      title="Expenses"
      actions={
        <LinkButton to="expenses/new" look="main">
          New expense
        </LinkButton>
      }
    >
      {can(expenses, "office") && <OfficeTabs current={tab} />}
      {children}
    </Page>
  );
}

function OfficeTabs({ current }: { current: Tab }) {
  const { person } = useApp();
  const { data: all = [] } = expensesApi.useQuery("all", {});
  const { data: owed = [] } = expensesApi.useQuery("toPayBack", {});
  const tabs: { to: Tab; name: string; count: number }[] = [
    { to: "expenses?show=all", name: "Everyone", count: all.length },
    {
      to: "expenses/payback",
      name: "To reimburse",
      count: owed.reduce((total, { costs }) => total + costs.length, 0),
    },
    {
      to: "expenses?show=mine",
      name: "Yours",
      count: all.filter(({ personId }) => personId === person.id).length,
    },
  ];
  return <Tabs label="Expenses" tabs={tabs} current={current} />;
}
