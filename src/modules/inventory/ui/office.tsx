/* What the pages for the office share. */
import type { ComponentType, ReactNode } from "react";
import { useApp } from "../../../web/app-context.ts";
import { Empty, LinkButton, Loaded, Page } from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { inventory } from "../schema.ts";
import { type FoundPart, inventoryApi } from "./api.ts";

function Elsewhere({ title, children }: { title: string; children: string }) {
  return (
    <Page title={title} narrow>
      <Empty action={<LinkButton to="inventory">Go to Inventory</LinkButton>}>{children}</Empty>
    </Page>
  );
}

/** Nothing links a field worker to these pages, but anyone can type an address. */
export function officeOnly(Screen: ComponentType<PageProps>) {
  return function OfficeScreen(props: PageProps) {
    const { can } = useApp();
    return can(inventory, "manage") ? (
      <Screen {...props} />
    ) : (
      <Elsewhere title="For the office">Only the office can change parts and order them.</Elsewhere>
    );
  };
}

export type OfficePart = FoundPart["part"] & NonNullable<FoundPart["office"]>;

/** Reads the part a form is about, with its prices. */
export function LoadedPart(props: { id: string; children: (part: OfficePart) => ReactNode }) {
  const reading = inventoryApi.useQuery("record", { id: props.id });
  return (
    <Loaded from={reading}>
      {(found) =>
        found.type === "part" && found.office ? (
          props.children({ ...found.part, ...found.office })
        ) : (
          <NoPart />
        )
      }
    </Loaded>
  );
}

export function NoPart() {
  return (
    <Elsewhere title="Which part?">This page is about one part. Open the part first.</Elsewhere>
  );
}
