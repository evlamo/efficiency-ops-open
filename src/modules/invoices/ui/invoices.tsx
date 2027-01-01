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
  Tabs,
  useDayText,
  whole,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STATE_TONES, STATES } from "../rules.ts";
import { invoicesApi } from "./api.ts";

type Invoice = NonNullable<ReturnType<typeof useInvoices>["data"]>[number];
type Payment = NonNullable<ReturnType<typeof usePayments>["data"]>[number];

const VIEWS = {
  unpaid: {
    name: "Unpaid",
    states: ["sent", "part", "late"],
    empty: "No one owes you anything right now.",
  },
  drafts: { name: "Drafts", states: ["draft"], empty: "No drafts." },
  closed: {
    name: "Closed",
    states: ["paid", "void"],
    empty: "Paid and void invoices show up here.",
  },
} as const;

const useInvoices = () => invoicesApi.useQuery("invoices", {});
const usePayments = () => invoicesApi.useQuery("payments", {});

export function InvoicesPage({ params }: PageProps) {
  const reading = useInvoices();
  const payments = usePayments();
  const show = params.get("show") ?? "unpaid";
  const view = show in VIEWS ? (show as keyof typeof VIEWS) : null;
  return (
    <Page
      title="Invoices"
      actions={
        <LinkButton to="invoices/new" look="main">
          New invoice
        </LinkButton>
      }
    >
      <Loaded from={reading}>
        {(invoices) => {
          const shownIn = (states: readonly string[]) =>
            invoices.filter(({ state }) => states.includes(state));
          const tabs = Object.entries(VIEWS).map(([id, { name, states }]) => ({
            to: `invoices?show=${id}`,
            name,
            count: shownIn(states).length,
          }));
          return (
            <>
              <Tabs
                label="Invoices"
                tabs={[...tabs, { to: "invoices?show=payments", name: "Payments" }]}
                current={`invoices?show=${show}`}
              />
              {view ? (
                <Invoices of={shownIn(VIEWS[view].states)} view={view} all={invoices} />
              ) : (
                <Loaded from={payments}>{(all) => <Payments of={all} />}</Loaded>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

const INVOICE_COLUMNS = [
  "Number",
  "Customer",
  "State",
  "Sent on",
  "Due on",
  "Before tax",
  "Tax",
  "Total",
  "Paid",
  "Owed",
  "Currency",
];
const invoiceRow = (invoice: Invoice) => [
  invoice.number,
  invoice.customerName,
  STATES[invoice.state],
  invoice.sentOn ?? "",
  invoice.dueOn ?? "",
  invoice.subtotalCents / 100,
  invoice.taxCents / 100,
  invoice.totalCents / 100,
  invoice.paidCents / 100,
  invoice.owedCents / 100,
  invoice.currency,
];

interface InvoicesProps {
  of: Invoice[];
  view: keyof typeof VIEWS;
  /** For the file, which has every invoice in it. */
  all: Invoice[];
}

function Invoices({ of, view, all }: InvoicesProps) {
  // What was due first comes first, so late ones are on top.
  const shown =
    view === "unpaid" ? of.toSorted((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? "")) : of;
  return (
    <>
      {shown.length > 0 ? (
        <Rows of={shown} keyOf={({ id }) => id}>
          {(invoice) => (
            <Row
              to={`invoices/${invoice.id}`}
              title={invoice.customerName}
              about={<About {...invoice} />}
              state={
                view !== "drafts" && (
                  <Badge tone={STATE_TONES[invoice.state]}>{STATES[invoice.state]}</Badge>
                )
              }
              end={
                <Money
                  cents={invoice.owedCents || invoice.totalCents}
                  currency={invoice.currency}
                />
              }
            />
          )}
        </Rows>
      ) : (
        <Empty>{VIEWS[view].empty}</Empty>
      )}
      <div className="actions">
        <CsvButton name="invoices" columns={INVOICE_COLUMNS} rows={all.map(invoiceRow)}>
          Save all invoices as CSV
        </CsvButton>
      </div>
    </>
  );
}

/** The amount of a row is what is still owed, so a part that was paid is said here. */
function About(invoice: Invoice) {
  const { number, dueOn, state, sentOn, paidCents, currency, firstLine, lineCount } = invoice;
  const dayText = useDayText();
  if (state === "draft") {
    if (lineCount === 0) return "No lines yet";
    return lineCount > 1 ? `${firstLine}, and ${lineCount - 1} more` : firstLine;
  }
  if (state === "paid" || state === "void") return `${number}, sent ${dayText(sentOn ?? "")}`;
  return (
    <>
      {number}, due {whole(dayText(dueOn ?? ""))}
      {paidCents > 0 && (
        <>
          , <Money cents={paidCents} currency={currency} /> paid
        </>
      )}
    </>
  );
}

const PAYMENT_COLUMNS = [
  "Invoice",
  "Customer",
  "Paid on",
  "Amount",
  "How",
  "Reference",
  "Currency",
];
const paymentRow = ({
  number,
  customerName,
  paidOn,
  amountCents,
  method,
  note,
  currency,
}: Payment) => [number, customerName, paidOn, amountCents / 100, method, note, currency];

function Payments({ of }: { of: Payment[] }) {
  const dayText = useDayText();
  if (of.length === 0) return <Empty>No payments yet. Record one on the invoice it is for.</Empty>;
  return (
    <>
      <Rows of={of.toReversed()} keyOf={({ id }) => id}>
        {({ invoiceId, number, customerName, paidOn, amountCents, method, currency }) => (
          <Row
            to={`invoices/${invoiceId}`}
            title={customerName}
            about={[number, method, dayText(paidOn)].join(", ")}
            end={<Money cents={amountCents} currency={currency} />}
          />
        )}
      </Rows>
      <div className="actions">
        <CsvButton name="payments" columns={PAYMENT_COLUMNS} rows={of.map(paymentRow)} />
      </div>
    </>
  );
}
