import { Form, LinkButton, Money, Notice, Page } from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { countOf, orderCents } from "../rules.ts";
import { orderInput } from "../schema.ts";
import { inventoryApi } from "./api.ts";
import { LoadedPart, NoPart, type OfficePart } from "./office.tsx";

export function OrderForm({ params }: PageProps) {
  const partId = params.get("part");
  if (!partId) return <NoPart />;
  return <LoadedPart id={partId}>{(part) => <Reorder part={part} />}</LoadedPart>;
}

function Total({ quantity, unitCents }: Record<string, unknown>) {
  if (typeof quantity !== "number" || typeof unitCents !== "number") return null;
  return (
    <p>
      Total{" "}
      <strong>
        <Money cents={orderCents({ quantity, unitCents })} />
      </strong>
    </p>
  );
}

function Reorder({ part }: { part: OfficePart }) {
  const needsYes = part.ordersNeedApproval;
  const order = inventoryApi.useAction("order", needsYes ? "Approval requested" : "Ordered");
  const { partId: _, ...shape } = orderInput;
  const page = `inventory/${part.id}`;
  return (
    <Page
      title="Reorder"
      back={{ to: page, label: part.name }}
      about={`${part.name}, ${countOf(part.onHand, part)} left, reorder at ${countOf(part.warnAt, part)}`}
      narrow
    >
      {part.openOrderId ? (
        <Notice
          tone="neutral"
          action={<LinkButton to={`inventory/${part.openOrderId}`}>Open the order</LinkButton>}
        >
          There is already an open order for this part.
        </Notice>
      ) : (
        <>
          <Notice tone={needsYes ? "neutral" : "warn"}>
            {needsYes
              ? "This needs approval first. Then place the order with your supplier."
              : "Approvals is off, so this is marked as ordered right away. You still need to place the order with your supplier."}
          </Notice>
          <Form
            shape={shape}
            start={{ quantity: part.orderSize, unitCents: part.costCents }}
            also={{ partId: part.id }}
            action={order}
            submit={needsYes ? "Request approval" : "Mark as ordered"}
            cancel={<LinkButton to={page}>Cancel</LinkButton>}
            onDone={({ id }) => goInstead(`inventory/${id}`)}
            summary={Total}
          />
        </>
      )}
    </Page>
  );
}
