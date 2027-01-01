import { useState } from "react";
import { formatDay } from "../../../core/days.ts";
import { InCurrency } from "../../../web/app-context.ts";
import {
  ActionButton,
  Badge,
  Columns,
  Empty,
  HistoryOf,
  Loaded,
  Notice,
  Page,
  Paper,
  ProblemNotice,
  RecordRows,
  Section,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STATE_TONES, STATES } from "../rules.ts";
import { invoicesApi } from "./api.ts";
import { useInvoiceSteps } from "./invoice-steps.tsx";
import { Payments } from "./payments.tsx";
import { type Work, WorkPicker } from "./work-picker.tsx";

export type Found = NonNullable<ReturnType<typeof invoicesApi.useQuery<"invoice">>["data"]>;

export function InvoicePage({ id }: PageProps) {
  const reading = invoicesApi.useQuery("invoice", { id });
  return <Loaded from={reading}>{(found) => <Invoice {...found} />}</Loaded>;
}

function Invoice({ invoice, payments, jobs, work, review, blocked }: Found) {
  const { state } = invoice.balance;
  const { buttons, notes } = useInvoiceSteps({ invoice, review, blocked });
  return (
    <InCurrency value={invoice.currency}>
      <Page
        title={invoice.number || `Invoice for ${invoice.toName}`}
        back={{ to: "invoices", label: "Invoices" }}
        state={<Badge tone={STATE_TONES[state]}>{STATES[state]}</Badge>}
        actions={buttons}
      >
        {notes}
        <Columns
          side={
            <>
              {invoice.state === "sent" && <Payments payments={payments} invoice={invoice} />}
              {jobs.length > 0 && (
                <Section title={jobs.length === 1 ? "Job" : "Jobs"}>
                  <RecordRows of={jobs} />
                </Section>
              )}
              <HistoryOf record={`invoices/${invoice.id}`} />
            </>
          }
        >
          <InvoicePaper {...invoice} />
          {work.length > 0 && <MoreWork invoice={invoice} work={work} />}
        </Columns>
      </Page>
    </InCurrency>
  );
}

const PAPER_KINDS = { draft: "Draft invoice", sent: "Invoice", void: "Void invoice" };

function InvoicePaper(invoice: Found["invoice"]) {
  const { lines, balance, state, sentOn, dueOn } = invoice;
  if (lines.length === 0) {
    return <Empty>This invoice is still empty.</Empty>;
  }
  const isPaidInPart = balance.paidCents !== 0;
  return (
    <Paper
      kind={PAPER_KINDS[state]}
      number={invoice.number}
      facts={{
        Date: sentOn && formatDay(sentOn, true),
        Due: dueOn && formatDay(dueOn, true),
      }}
      from={invoice}
      to={{ name: invoice.toName, contact: invoice.toContact, address: invoice.toAddress }}
      about={invoice.note}
      lines={lines}
      totals={balance}
      tax={{ name: invoice.taxName, percent: invoice.taxPercent }}
      after={isPaidInPart ? { Paid: -balance.paidCents, "Balance due": balance.owedCents } : {}}
      foot={invoice.terms}
    />
  );
}

/** Work of the same customer that is not on any invoice, while this one is still a draft. */
function MoreWork({ invoice, work }: { invoice: Found["invoice"]; work: Work[] }) {
  const add = invoicesApi.useAction("addWork", "Added to the invoice");
  const [ticked, setTicked] = useState<string[]>([]);
  // What was just added, here or by someone else, is no longer offered.
  const chosen = ticked.filter((ref) => work.some((item) => item.ref === ref && !item.blocked));
  const { id, version, toName } = invoice;
  return (
    <Section title={`More unbilled work for ${toName}`}>
      <WorkPicker {...{ work, chosen }} onChange={setTicked} />
      <ProblemNotice of={[add]} />
      {chosen.length > 0 ? (
        <div>
          <ActionButton
            action={add}
            input={{
              id,
              version,
              work: work
                .filter(({ ref }) => chosen.includes(ref))
                .map(({ ref, cents }) => ({ ref, shownCents: cents })),
            }}
          >
            Add to this invoice
          </ActionButton>
        </div>
      ) : (
        <Notice tone="neutral">Check the work you want to add to this invoice.</Notice>
      )}
    </Section>
  );
}
