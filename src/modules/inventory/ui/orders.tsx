import { Badge, Empty, Loaded, Money, Row, Rows, Section } from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import { amountOf, isOpen, ORDER_TONES } from "../rules.ts";
import { ORDER_STATES } from "../schema.ts";
import { type FoundOrder, inventoryApi } from "./api.ts";
import { InventoryPage } from "./inventory-page.tsx";
import { ReceiveButton } from "./receive-button.tsx";

export function OrdersPage() {
  const reading = inventoryApi.useQuery("orders", {});
  return (
    <InventoryPage tab="inventory/orders">
      <Loaded from={reading}>
        {(orders) =>
          orders.length > 0 ? (
            <>
              <Orders
                title={ORDER_STATES.approved}
                of={orders.filter(({ state }) => state === "approved")}
              />
              <Orders
                title={ORDER_STATES.waiting}
                of={orders.filter(({ state }) => state === "waiting")}
              />
              <Orders title="Closed" of={orders.filter((order) => !isOpen(order))} />
            </>
          ) : (
            <Empty>No orders yet. Open a part and press Reorder.</Empty>
          )
        }
      </Loaded>
    </InventoryPage>
  );
}

function Orders({ title, of }: { title: string; of: FoundOrder[] }) {
  if (of.length === 0) return null;
  return (
    <Section title={title}>
      <Rows of={of} keyOf={({ id }) => id}>
        {(order) => <OrderRow order={order} />}
      </Rows>
    </Section>
  );
}

function OrderRow({ order }: { order: FoundOrder }) {
  const to = `inventory/${order.id}`;
  const title = amountOf(order.quantity, { name: order.partName, unit: order.unit });
  const rest = {
    about: `Requested by ${order.askedByName}`,
    end: <Money cents={order.totalCents} currency={order.currency} />,
  };
  // A link cannot hold a button, so here only the name is the link.
  return order.state === "approved" ? (
    <Row
      {...rest}
      title={<a href={hrefTo(to)}>{title}</a>}
      state={<ReceiveButton order={order} />}
    />
  ) : (
    <Row
      {...rest}
      to={to}
      title={title}
      // The heading above already says that an open one waits.
      state={
        !isOpen(order) && <Badge tone={ORDER_TONES[order.state]}>{ORDER_STATES[order.state]}</Badge>
      }
    />
  );
}
