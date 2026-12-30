import { useState } from "react";
import { useApp } from "../../../web/app-context.ts";
import { Badge, Empty, Loaded, Row, Rows, Search, Section } from "../../../web/kit/index.ts";
import { countOf, partState } from "../rules.ts";
import { inventory } from "../schema.ts";
import { InventoryPage, useParts } from "./inventory-page.tsx";

type Part = NonNullable<ReturnType<typeof useParts>["data"]>[number];

export function PartsPage() {
  const { can } = useApp();
  const mayManage = can(inventory, "manage");
  const reading = useParts();
  return (
    <InventoryPage tab="inventory">
      <Loaded from={reading}>
        {(parts) =>
          parts.length > 0 ? (
            <Parts parts={parts} />
          ) : (
            <Empty>
              {mayManage
                ? "No parts yet. Start with the ones you run out of most."
                : "The office has not added any parts yet."}
            </Empty>
          )
        }
      </Loaded>
    </InventoryPage>
  );
}

function Parts({ parts }: { parts: Part[] }) {
  const { can } = useApp();
  const [wanted, setWanted] = useState("");
  const shown = parts.filter(({ name, code }) =>
    `${name} ${code}`.toLowerCase().includes(wanted.trim().toLowerCase()),
  );
  const inUse = shown.filter(({ active }) => active);
  const putAway = shown.filter(({ active }) => !active);
  return (
    <>
      <Search label="Find by name or part number" value={wanted} onChange={setWanted} />
      {inUse.length > 0 ? (
        <PartRows of={inUse} />
      ) : (
        <Empty>{wanted ? `No parts in use match "${wanted}".` : "No parts are in use."}</Empty>
      )}
      {can(inventory, "manage") && putAway.length > 0 && (
        <Section title="Not in use">
          <PartRows of={putAway} />
        </Section>
      )}
    </>
  );
}

/** A low part says what it was measured against. */
function aboutOf(part: Part): string {
  const limit = part.low && `reorder at ${countOf(part.warnAt, part)}`;
  return [part.code, limit].filter(Boolean).join(", ");
}

function PartRows({ of }: { of: Part[] }) {
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(part) => {
        const { state, tone } = partState(part, part);
        return (
          <Row
            to={`inventory/${part.id}`}
            title={part.name}
            about={aboutOf(part)}
            state={(part.low || part.onOrder) && <Badge tone={tone}>{state}</Badge>}
            end={`${countOf(part.onHand, part)} left`}
          />
        );
      }}
    </Rows>
  );
}
