import { base } from "../../../core/base/schema.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  CsvButton,
  Empty,
  LinkButton,
  Loaded,
  Money,
  Notice,
  Row,
  Rows,
  Section,
} from "../../../web/kit/index.ts";
import { hoursText } from "../rules.ts";
import { timeApi } from "./api.ts";
import { TimePage } from "./time-page.tsx";

type Unbilled = NonNullable<ReturnType<typeof timeApi.useQuery<"unbilled">>["data"]>;
type Customer = Unbilled["customers"][number];

const CSV_COLUMNS = ["Customer", "Job", "Who", "Day", "Work done", "Hours", "Amount"];
const csvRows = ({ customerName, jobs }: Customer) =>
  jobs.flatMap(({ jobLabel, entries }) =>
    entries.map(({ personName, day, note, hours, amountCents }) => [
      customerName,
      jobLabel,
      personName,
      day,
      note,
      hours / 100,
      amountCents / 100,
    ]),
  );

export function UnbilledPage() {
  const reading = timeApi.useQuery("unbilled", {});
  return (
    <TimePage tab="time/unbilled">
      <Loaded from={reading}>
        {(unbilled) => (
          <>
            {unbilled.customers.length > 0 && <Customers {...unbilled} />}
            {unbilled.withoutQuote.length > 0 && <WithoutQuote jobs={unbilled.withoutQuote} />}
            {unbilled.customers.length + unbilled.withoutQuote.length === 0 && (
              <Empty>No hours to bill. All approved hours have been billed.</Empty>
            )}
          </>
        )}
      </Loaded>
    </TimePage>
  );
}

/** No quote bills these hours and no invoice offers them, so a person has to. */
function WithoutQuote({ jobs }: { jobs: Unbilled["withoutQuote"] }) {
  return (
    <Section title="Fixed price, no invoice yet">
      <p className="soft">
        These jobs have no quote. Enter the agreed price on an invoice for the job.
      </p>
      <Rows of={jobs} keyOf={({ jobId }) => jobId}>
        {(job) => (
          <Row
            to={`jobs/${job.jobId}`}
            title={job.jobLabel}
            about={job.customerName}
            end={hoursText(job.hours)}
          />
        )}
      </Rows>
    </Section>
  );
}

function Customers({ customers, hours, amountCents, hoursWithoutRate }: Unbilled) {
  const { can, isOn } = useApp();
  const settings = can(base, "settings") && <LinkButton to="settings/modules">Settings</LinkButton>;
  return (
    <>
      {hoursWithoutRate > 0 && (
        <Notice tone="warn" action={settings}>
          No hourly rate is set, so{" "}
          {hoursWithoutRate === hours
            ? "nothing can be billed."
            : `${hoursText(hoursWithoutRate)} here cannot be billed.`}
        </Notice>
      )}
      {hoursWithoutRate === 0 && !isOn("invoices") && (
        <Notice tone="neutral" action={settings}>
          Turn on Invoices to bill these, or save them as CSV.
        </Notice>
      )}
      <p>
        {hoursText(hours)}, <Money cents={amountCents} /> before tax
      </p>
      {customers.map((customer) => (
        <Section
          key={customer.customerId}
          title={customer.customerName}
          action={
            isOn("invoices") &&
            customer.amountCents > 0 && (
              <LinkButton to={`invoices/new?customer=${customer.customerId}`}>
                New invoice
                <span className="unseen"> for {customer.customerName}</span>
              </LinkButton>
            )
          }
        >
          <Rows of={customer.jobs} keyOf={({ jobId }) => jobId}>
            {(job) => (
              <Row
                to={`jobs/${job.jobId}`}
                title={job.jobLabel}
                about={hoursText(job.hours)}
                end={<Money cents={job.amountCents} />}
              />
            )}
          </Rows>
        </Section>
      ))}
      <div>
        <CsvButton name="hours to bill" columns={CSV_COLUMNS} rows={customers.flatMap(csvRows)} />
      </div>
    </>
  );
}
