import { type Day, isDay } from "../../../core/days.ts";
import { moduleApi } from "../../../web/data.tsx";
import type module from "../module.ts";

export const schedulingApi = moduleApi<typeof module>("scheduling");

export type FoundVisit = NonNullable<ReturnType<typeof schedulingApi.useQuery<"visit">>["data"]>;

/** The day in the address, or today when there is none or it is not a day. */
export function dayIn(params: URLSearchParams, today: Day): Day {
  const day = params.get("on") ?? "";
  return isDay(day) ? day : today;
}
