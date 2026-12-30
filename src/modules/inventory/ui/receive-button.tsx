import { AskButton } from "../../../web/kit/index.ts";
import { amountOf } from "../rules.ts";
import { receiveInput } from "../schema.ts";
import { type FoundOrder, inventoryApi } from "./api.ts";

/** Starts from what was ordered, because that is usually what came. */
export function ReceiveButton({ order, look }: { order: FoundOrder; look?: "main" }) {
  const receive = inventoryApi.useAction("receive", "Received. The count went up");
  const ordered = amountOf(order.quantity, { name: order.partName, unit: order.unit });
  return (
    <AskButton
      label="Receive"
      title={`Receive ${ordered}`}
      look={look}
      about="This adds the parts to the count and closes the order. If some are missing, reorder the rest."
      shape={receiveInput}
      start={order}
      suggests
      also={{ id: order.id, version: order.version }}
      action={receive}
      submit="Receive"
    />
  );
}
