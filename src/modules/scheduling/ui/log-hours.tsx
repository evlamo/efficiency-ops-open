import { useApp } from "../../../web/app-context.ts";
import { LinkButton } from "../../../web/kit/index.ts";
import type { FoundVisit } from "./api.ts";

/** The next step after a visit, for the one who did it, when Time and billing is on. */
export function LogHours({ visit, look }: { visit: FoundVisit; look?: "main" }) {
  const { isOn, person } = useApp();
  const isTheirs = visit.personId === person.id;
  if (!isOn("time") || !isTheirs || visit.state !== "finished") return null;
  return (
    <LinkButton to={`time/new?job=${visit.jobId}&day=${visit.day}`} look={look}>
      Log hours
    </LinkButton>
  );
}
