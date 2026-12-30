import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const inventoryApi = moduleApi<typeof module>("inventory");

type FoundRecord = NonNullable<ReturnType<typeof inventoryApi.useQuery<"record">>["data"]>;
export type FoundPart = Extract<FoundRecord, { type: "part" }>;
export type FoundUse = Extract<FoundRecord, { type: "use" }>;
export type FoundOrder = Extract<FoundRecord, { type: "order" }>["order"];
