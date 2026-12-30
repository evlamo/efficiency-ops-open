import type { ReactNode } from "react";
import { Card, Facts, whole } from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import type { FoundVisit } from "./api.ts";

/** Opens the map app on a phone. Nothing is sent before somebody presses it. */
const mapOf = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

interface VisitFactsProps {
  visit: FoundVisit;
  /** True when the title above already names the job. */
  isNamed?: boolean;
  /** The next step. */
  children?: ReactNode;
}

/** What a worker needs on the way: where to go, who to call and what to do. */
export function VisitFacts({ visit, isNamed, children }: VisitFactsProps) {
  const { job, jobId, customer, note, reason, state } = visit;
  return (
    <Card>
      <Facts
        of={{
          Job: (
            <a href={hrefTo(`jobs/${jobId}`)}>
              {whole(isNamed ? job.number : `${job.number} ${job.title}`)}
            </a>
          ),
          Customer: customer.name,
          Address: customer.address && (
            <a href={mapOf(customer.address)} target="_blank" rel="noreferrer">
              {customer.address}
            </a>
          ),
          Contact: customer.contact,
          Phone: customer.phone && <a href={`tel:${customer.phone}`}>{customer.phone}</a>,
          "Job notes": job.notes,
          "Visit note": note,
          [state === "cancelled" ? "Why canceled" : "Why reopened"]: reason,
        }}
      />
      {children}
    </Card>
  );
}
