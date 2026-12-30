/* The office starts at the week, a field worker at their own day. */
import { useApp } from "../../../web/app-context.ts";
import type { PageProps } from "../../../web/screens.ts";
import { scheduling } from "../schema.ts";
import { DayPage } from "./day.tsx";
import { WeekPage } from "./week.tsx";

export function StartPage(props: PageProps) {
  const { can } = useApp();
  return can(scheduling, "plan") ? <WeekPage {...props} /> : <DayPage {...props} />;
}
