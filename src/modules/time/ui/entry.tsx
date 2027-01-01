import { DECIDING_ALONE } from "../../../core/deciding.ts";
import { text } from "../../../core/fields.ts";
import {
  AskButton,
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  LinkButton,
  Loaded,
  Money,
  Notice,
  Page,
  useDayText,
} from "../../../web/kit/index.ts";
import { goInstead, hrefTo } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { hoursText } from "../rules.ts";
import { timeApi } from "./api.ts";
import { weekPath } from "./time-page.tsx";

export function EntryPage({ id }: PageProps) {
  const reading = timeApi.useQuery("entry", { id });
  return <Loaded from={reading}>{(found) => <Entry {...found} />}</Loaded>;
}

type Found = NonNullable<ReturnType<typeof timeApi.useQuery<"entry">>["data"]>;

function Entry({ entry, office }: Found) {
  const { id, version } = entry;
  const dayText = useDayText();
  const sendBack = timeApi.useAction("sendBack", "Hours sent back");
  const reopen = timeApi.useAction("reopen", "Hours reopened");
  const remove = timeApi.useAction("remove", "Hours removed");
  const mayCorrect = office?.whyNotCorrect === null;
  const canSendBack = mayCorrect && entry.state === "waiting";
  const canReopen = mayCorrect && entry.state === "approved" && !entry.billed;
  const week = weekPath(entry.personId, entry.day);
  return (
    <Page
      title={`${entry.personName}, ${hoursText(entry.hours)}`}
      // Whoever can send it back can also approve it, and that is done in the list.
      back={
        canSendBack
          ? { to: "time/approve", label: "Time and billing" }
          : { to: week, label: "Hours" }
      }
      state={<Badge tone={entry.status.tone}>{entry.status.state}</Badge>}
      actions={
        <>
          {!entry.whyNotChange && (
            <LinkButton to={`time/${id}/edit`} look="main">
              Edit
            </LinkButton>
          )}
          {canSendBack && (
            <AskButton
              label="Send back"
              shape={{ reason: text("What should they check?", { max: 300 }) }}
              also={{ id, version }}
              action={sendBack}
              submit="Send back"
            />
          )}
          {canReopen && (
            <AskButton
              label="Reopen"
              about="They will need approval again before they can be billed."
              shape={{ reason: text("Why reopen them?", { max: 300 }) }}
              also={{ id, version }}
              action={reopen}
              submit="Reopen"
            />
          )}
          {!entry.whyNotChange && (
            <AskButton
              label="Remove"
              title="Remove these hours"
              about="This cannot be undone. The job history shows who removed them."
              shape={{}}
              also={{ id, version }}
              action={remove}
              submit="Remove"
              danger
              onDone={() => goInstead(week)}
            />
          )}
        </>
      }
    >
      {entry.whyNotChange && !canReopen && <Notice tone="neutral">{entry.whyNotChange}</Notice>}
      {(canSendBack || canReopen) && office?.aloneToCorrect && (
        <Notice tone="warn">{DECIDING_ALONE}</Notice>
      )}
      <Columns side={<HistoryOf record={`time/${id}`} />}>
        <Card>
          <Facts
            of={{
              [entry.state === "sentBack" ? "Sent back" : "Reopened"]: entry.reason,
              Job: <a href={hrefTo(`jobs/${entry.jobId}`)}>{entry.jobLabel}</a>,
              Day: dayText(entry.day),
              "Work done": entry.note,
              "Approved by": office?.approvedByName ?? "",
              Amount: office?.billing ? (
                <>
                  <Money cents={office.billing.amountCents} currency={office.billingCurrency} />
                  {office.billing.rateCents === null ? (
                    ", as changed on the invoice"
                  ) : (
                    <>
                      , at{" "}
                      <Money cents={office.billing.rateCents} currency={office.billingCurrency} />{" "}
                      per hour
                    </>
                  )}
                </>
              ) : null,
              Invoice: office?.invoice ? (
                <a href={hrefTo(office.invoice.ref)}>{office.invoice.title}</a>
              ) : null,
            }}
          />
        </Card>
      </Columns>
    </Page>
  );
}
