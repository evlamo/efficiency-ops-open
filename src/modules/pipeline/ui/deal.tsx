import { formatDay } from "../../../core/days.ts";
import { formatHundredths } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Badge,
  Card,
  Columns,
  Empty,
  Facts,
  HistoryOf,
  Loaded,
  Page,
  Paper,
  RelatedPanels,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { linesOf, STAGE_TONES, totalOf } from "../rules.ts";
import { STAGES } from "../schema.ts";
import { pipelineApi } from "./api.ts";
import { useDealSteps } from "./deal-steps.tsx";

export function DealPage({ id }: PageProps) {
  const reading = pipelineApi.useQuery("deal", { id });
  return <Loaded from={reading}>{(found) => <Deal {...found} />}</Loaded>;
}

export type FoundDeal = NonNullable<ReturnType<typeof pipelineApi.useQuery<"deal">>["data"]>;

function Deal(found: FoundDeal) {
  const { deal, customer, ownerName, related } = found;
  const { buttons, notes } = useDealSteps(found);
  return (
    <Page
      title={deal.title}
      back={{ to: "pipeline", label: "Pipeline" }}
      state={<Badge tone={STAGE_TONES[deal.stage]}>{STAGES[deal.stage]}</Badge>}
      actions={buttons}
    >
      {notes}
      <Columns
        side={
          <>
            <Card>
              <Facts
                of={{
                  Customer: <a href={hrefTo(`customers/${customer.id}`)}>{customer.name}</a>,
                  "Assigned to": ownerName,
                  Job: deal.jobId && <a href={hrefTo(`jobs/${deal.jobId}`)}>Open the job</a>,
                  "Why it was lost": deal.lostReason,
                  Notes: deal.notes,
                }}
              />
            </Card>
            <RelatedPanels parts={related} except="pipeline" />
            <HistoryOf record={`pipeline/${deal.id}`} />
          </>
        }
      >
        <Quote {...found} />
      </Columns>
    </Page>
  );
}

function Quote({ deal, customer, quoteDays }: FoundDeal) {
  const { company } = useApp();
  if (deal.lines.length === 0) {
    return <Empty>No quote yet. A quote lists the work and the price.</Empty>;
  }
  const kind = deal.billing === "fixed" ? "Quote" : "Estimate";
  // One that was changed after it was sent keeps its number, but is a draft again.
  const isDraft = deal.stage === "new" || !deal.quoteNumber;
  const differs =
    !isDraft &&
    (deal.title !== deal.quoteTitle ||
      customer.name !== deal.toName ||
      customer.contact !== deal.toContact ||
      customer.address !== deal.toAddress);
  return (
    <>
      {isDraft && deal.taxPercent !== company.taxPercent && (
        <p className="soft">
          This draft keeps {formatHundredths(deal.taxPercent)}% tax. Settings now uses{" "}
          {formatHundredths(company.taxPercent)}%. Edit and save the quote to use the new rate.
        </p>
      )}
      {differs && (
        <p className="soft">
          The deal title or customer details have changed since this quote was sent.
        </p>
      )}
      <Paper
        kind={isDraft ? `Draft ${kind.toLowerCase()}` : kind}
        number={deal.quoteNumber}
        facts={{
          ...(deal.sentOn && { Date: formatDay(deal.sentOn, true) }),
          ...(deal.validUntil
            ? { "Valid until": formatDay(deal.validUntil, true) }
            : { "Valid for": `${quoteDays} days` }),
        }}
        from={deal}
        to={{ name: deal.toName, contact: deal.toContact, address: deal.toAddress }}
        about={
          deal.billing === "fixed"
            ? deal.quoteTitle
            : `${deal.quoteTitle}. This is an estimate. You will be billed for actual time and materials.`
        }
        lines={linesOf(deal)}
        totals={totalOf(deal)}
        tax={{ name: deal.taxName, percent: deal.taxPercent }}
        foot={deal.terms}
      />
    </>
  );
}
