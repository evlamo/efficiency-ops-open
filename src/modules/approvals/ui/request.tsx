import { Fragment } from "react";
import { DECIDING_ALONE } from "../../../core/deciding.ts";
import { text } from "../../../core/fields.ts";
import { InCurrency } from "../../../web/app-context.ts";
import {
  ActionButton,
  AskButton,
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  Loaded,
  Money,
  Notice,
  Page,
  ProblemNotice,
  RecordRows,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STATE_TONES } from "../rules.ts";
import { STATES } from "../schema.ts";
import { approvalsApi } from "./api.ts";

export function RequestPage({ id }: PageProps) {
  const reading = approvalsApi.useQuery("request", { id });
  const decide = approvalsApi.useAction("decide", "Decision saved");
  const dayText = useDayText();
  const withdraw = approvalsApi.useAction("withdraw", "Request withdrawn");
  return (
    <Loaded from={reading}>
      {({ request, about }) => {
        const { sums } = request;
        const seen = { id, version: request.version };
        const isWaiting = request.state === "waiting";
        const mayDecide = request.whyNot === null;
        return (
          <Page
            title={request.title}
            back={{ to: "approvals", label: "Approvals" }}
            state={<Badge tone={STATE_TONES[request.state]}>{STATES[request.state]}</Badge>}
            actions={
              <>
                {mayDecide && (
                  <>
                    <ActionButton look="main" action={decide} input={{ ...seen, approve: true }}>
                      Approve
                    </ActionButton>
                    <AskButton
                      label="Decline"
                      shape={{ answer: text("Reason", { max: 500 }) }}
                      also={{ ...seen, approve: false }}
                      action={decide}
                      submit="Decline"
                      danger
                    />
                  </>
                )}
                {isWaiting && request.isMine && !request.about && (
                  <AskButton
                    label="Withdraw"
                    title="Withdraw this request"
                    about="No one will need to decide on it. You can always send a new one."
                    shape={{}}
                    also={seen}
                    action={withdraw}
                    submit="Withdraw request"
                    cancelLabel="Keep the request"
                    danger
                  />
                )}
              </>
            }
          >
            <ProblemNotice of={[decide]} />
            {isWaiting && request.whyNot && <Notice tone="neutral">{request.whyNot}</Notice>}
            {mayDecide && request.isAlone && <Notice tone="warn">{DECIDING_ALONE}</Notice>}
            <Columns side={<HistoryOf record={`approvals/${id}`} />}>
              <InCurrency value={request.currency}>
                <Card>
                  <Facts
                    of={{
                      "Requested by": `${request.askedByName}, ${dayText(request.askedOn)}`,
                      Type: request.kind,
                      Amount: sums.length === 0 && request.amountCents > 0 && (
                        <Money cents={request.amountCents} />
                      ),
                      Why: request.reason,
                      "Decided by":
                        request.decidedOn &&
                        `${request.decidedByName}, ${dayText(request.decidedOn)}`,
                      Note: request.answer,
                    }}
                  />
                  {sums.length > 0 && <Sums of={sums} />}
                </Card>
              </InCurrency>
              {about && (
                <Section title="What this is for">
                  <RecordRows of={[about]} />
                </Section>
              )}
            </Columns>
          </Page>
        );
      }}
    </Loaded>
  );
}

/** The way to a total, such as what a discount leaves of a quote. The last one is the total. */
function Sums({ of }: { of: { label: string; cents: number }[] }) {
  return (
    <dl className="totals">
      {of.map(({ label, cents }, index) => {
        const look = index === of.length - 1 ? "total" : undefined;
        return (
          <Fragment key={label}>
            <dt className={look}>{label}</dt>
            <dd className={look}>
              <Money cents={cents} />
            </dd>
          </Fragment>
        );
      })}
    </dl>
  );
}
