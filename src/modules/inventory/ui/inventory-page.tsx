/* The frame around the two lists. The office gets tabs, field workers only have the parts. */
import type { ReactNode } from "react";
import { useApp } from "../../../web/app-context.ts";
import { LinkButton, Page, Tabs } from "../../../web/kit/index.ts";
import { isOpen } from "../rules.ts";
import { inventory } from "../schema.ts";
import { inventoryApi } from "./api.ts";

type Tab = "inventory" | "inventory/orders";

export const useParts = () => inventoryApi.useQuery("parts", {});

export function InventoryPage({ tab, children }: { tab: Tab; children: ReactNode }) {
  const { can } = useApp();
  const mayManage = can(inventory, "manage");
  const isEmpty = useParts().data?.length === 0;
  return (
    <Page
      title="Inventory"
      actions={
        <>
          {!isEmpty && (
            <LinkButton to="inventory/use" look="main">
              Use parts
            </LinkButton>
          )}
          {mayManage && (
            <LinkButton to="inventory/new" look={isEmpty ? "main" : "plain"}>
              New part
            </LinkButton>
          )}
        </>
      }
    >
      {mayManage && <OfficeTabs current={tab} />}
      {children}
    </Page>
  );
}

function OfficeTabs({ current }: { current: Tab }) {
  const { data: parts = [] } = useParts();
  const { data: orders = [] } = inventoryApi.useQuery("orders", {});
  const tabs = [
    { to: "inventory", name: "Parts", count: parts.length },
    { to: "inventory/orders", name: "Orders", count: orders.filter(isOpen).length },
  ];
  return <Tabs label="Inventory" tabs={tabs} current={current} />;
}
