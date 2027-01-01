import { useApp } from "../../../web/app-context.ts";
import {
  AskButton,
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  LinkButton,
  Money,
  Notice,
  Page,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import { amountOf, isOpen, ORDER_TONES } from "../rules.ts";
import { cancelInput, ORDER_STATES } from "../schema.ts";
import { type FoundOrder, inventoryApi } from "./api.ts";
import { ReceiveButton } from "./receive-button.tsx";

export function OrderPage({ order }: { order: FoundOrder }) {
  const { isOn } = useApp();
  const cancel = inventoryApi.useAction("cancelOrder", "Order canceled");
  const { id, state } = order;
  return (
    <Page
      title={amountOf(order.quantity, { name: order.partName, unit: order.unit })}
      back={{ to: "inventory/orders", label: "Orders" }}
      state={<Badge tone={ORDER_TONES[state]}>{ORDER_STATES[state]}</Badge>}
      actions={
        <>
          {state === "approved" && <ReceiveButton order={order} look="main" />}
          {state === "waiting" && isOn("approvals") && (
            <LinkButton to="approvals" look="main">
              Open Approvals
            </LinkButton>
          )}
          {isOpen(order) && (
            <AskButton
              label="Cancel the order"
              about="If you already placed it with the supplier, tell them too."
              shape={cancelInput}
              also={{ id, version: order.version }}
              action={cancel}
              submit="Cancel the order"
              cancelLabel="Keep the order"
              danger
            />
          )}
        </>
      }
    >
      {order.note && <Notice tone="warn">{order.note}</Notice>}
      <Columns side={<HistoryOf record={`inventory/${id}`} />}>
        <Card>
          <Facts
            of={{
              Part: <a href={hrefTo(`inventory/${order.partId}`)}>{order.partName}</a>,
              "Requested by": order.askedByName,
              "Unit cost": <Money cents={order.unitCents} currency={order.currency} />,
              Total: <Money cents={order.totalCents} currency={order.currency} />,
              "Decided by": order.decidedByName,
              Reason: order.answer,
            }}
          />
        </Card>
      </Columns>
    </Page>
  );
}
