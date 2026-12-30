/* The office starts with the hours that wait for a yes, a field worker with their own. */
import { useApp } from "../../../web/app-context.ts";
import type { PageProps } from "../../../web/screens.ts";
import { time } from "../schema.ts";
import { ApprovePage } from "./approve.tsx";
import { HoursPage } from "./hours.tsx";

export function StartPage(props: PageProps) {
  const { can } = useApp();
  const showsHours = props.params.get("show") === "hours" || !can(time, "approve");
  return showsHours ? <HoursPage {...props} /> : <ApprovePage />;
}
