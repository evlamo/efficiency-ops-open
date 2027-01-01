import { Fragment } from "react";
import { sum } from "../../../core/money.ts";
import {
  Badge,
  CsvButton,
  Empty,
  LinkButton,
  Loaded,
  Money,
  Page,
  Row,
  Rows,
  Section,
  SideBySide,
  Tabs,
  useDayText,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STAGES } from "../schema.ts";
import { pipelineApi } from "./api.ts";

type Deal = NonNullable<ReturnType<typeof useDeals>["data"]>[number];
const useDeals = () => pipelineApi.useQuery("board", {});

const CSV_COLUMNS = [
  "Deal",
  "Customer",
  "Stage",
  "Quote",
  "Total",
  "Sent on",
  "Closed on",
  "Currency",
];
const csvRow = (deal: Deal) => [
  deal.quoteTitle,
  deal.toName,
  STAGES[deal.stage],
  deal.quoteNumber,
  deal.totalCents / 100,
  deal.sentOn ?? "",
  deal.closedOn ?? "",
  deal.currency,
];

export function DealsPage({ params }: PageProps) {
  const show = params.get("show") ?? "open";
  const reading = useDeals();
  return (
    <Page
      title="Pipeline"
      actions={
        <LinkButton to="pipeline/new" look="main">
          New deal
        </LinkButton>
      }
    >
      <Loaded from={reading}>
        {(deals) => {
          const at = (stage: Deal["stage"]) => deals.filter((deal) => deal.stage === stage);
          const tabs = [
            {
              to: "pipeline?show=open",
              name: "Open",
              count: at("new").length + at("quoted").length,
            },
            { to: "pipeline?show=won", name: "Won", count: at("won").length },
            { to: "pipeline?show=lost", name: "Lost", count: at("lost").length },
          ];
          return (
            <>
              <Tabs label="Deals" tabs={tabs} current={`pipeline?show=${show}`} />
              {show === "open" ? (
                <SideBySide>
                  <Stage title={STAGES.new} deals={at("new")}>
                    No deals to quote. Add one when someone asks for a price.
                  </Stage>
                  <Stage title={STAGES.quoted} deals={at("quoted")}>
                    No quotes are waiting on a customer. They show up here once you mark them as
                    sent.
                  </Stage>
                </SideBySide>
              ) : (
                <Deals of={at(show === "won" ? "won" : "lost")}>None yet.</Deals>
              )}
              <div className="actions">
                <CsvButton name="deals" columns={CSV_COLUMNS} rows={deals.map(csvRow)}>
                  Save all deals as CSV
                </CsvButton>
              </div>
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

function Stage({ title, deals, children }: { title: string; deals: Deal[]; children: string }) {
  // Quotes sent before the company changed its currency are added up on their own.
  const totals = [...Map.groupBy(deals, ({ currency }) => currency)]
    .map(([currency, of]) => ({ currency, cents: sum(of.map(({ totalCents }) => totalCents)) }))
    .filter(({ cents }) => cents > 0);
  return (
    <Section
      title={title}
      action={
        <span className="soft small number">
          {totals.map(({ currency, cents }, index) => (
            <Fragment key={currency}>
              {index > 0 && " + "}
              <Money {...{ currency, cents }} />
            </Fragment>
          ))}
        </span>
      }
    >
      <Deals of={deals}>{children}</Deals>
    </Section>
  );
}

function Deals({ of, children }: { of: Deal[]; children: string }) {
  const dayText = useDayText();
  if (of.length === 0) return <Empty>{children}</Empty>;
  function when({ stage, validUntil, closedOn }: Deal) {
    if (stage === "quoted" && validUntil) return `valid until ${dayText(validUntil)}`;
    return closedOn && `${stage} ${dayText(closedOn)}`;
  }
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(deal) => (
        <Row
          to={`pipeline/${deal.id}`}
          title={deal.title}
          about={[deal.quoteNumber, deal.customerName, when(deal)].filter(Boolean).join(", ")}
          state={stateOf(deal)}
          end={
            deal.totalCents > 0 ? (
              <Money cents={deal.totalCents} currency={deal.currency} />
            ) : (
              "No quote yet"
            )
          }
        />
      )}
    </Rows>
  );
}

/** Only for a discount that somebody in the company has to agree to, or did. */
function stateOf({ stage, discountState }: Deal) {
  if (stage !== "new" || discountState === "none") return null;
  if (discountState === "waiting") return <Badge tone="warn">Discount needs approval</Badge>;
  return discountState === "approved" ? (
    <Badge tone="good">Discount approved</Badge>
  ) : (
    <Badge tone="bad">Discount declined</Badge>
  );
}
