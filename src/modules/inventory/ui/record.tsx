import { Loaded } from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { inventoryApi } from "./api.ts";
import { OrderPage } from "./order.tsx";
import { PartPage } from "./part.tsx";
import { UsePage } from "./use.tsx";

/** Parts, uses and orders share the address "inventory/ID". */
export function RecordPage({ id }: PageProps) {
  const reading = inventoryApi.useQuery("record", { id });
  return (
    <Loaded from={reading}>
      {(found) => {
        if (found.type === "part") return <PartPage {...found} />;
        return found.type === "use" ? <UsePage {...found} /> : <OrderPage order={found.order} />;
      }}
    </Loaded>
  );
}
