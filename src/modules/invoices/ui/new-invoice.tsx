import { useState } from "react";
import { sum } from "../../../core/money.ts";
import {
  ActionButton,
  Empty,
  LinkButton,
  Loaded,
  Money,
  Page,
  ProblemNotice,
  Row,
  Rows,
  Section,
} from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { invoicesApi } from "./api.ts";
import { type Work, WorkPicker } from "./work-picker.tsx";

export function NewInvoice({ params }: PageProps) {
  const customerId = params.get("customer");
  return customerId ? (
    <ChooseWork key={customerId} customerId={customerId} jobId={params.get("job")} />
  ) : (
    <ChooseCustomer />
  );
}

function ChooseCustomer() {
  const reading = invoicesApi.useQuery("ready", {});
  return (
    <Page
      title="New invoice"
      back={{ to: "invoices", label: "Invoices" }}
      about="Who is it for?"
      narrow
    >
      <Loaded from={reading}>
        {(customers) => {
          const ready = customers.filter(({ cents }) => cents > 0);
          const others = customers.filter(({ cents }) => cents <= 0);
          return (
            <>
              <Section title="Work ready to bill">
                {ready.length > 0 ? (
                  <Customers of={ready} />
                ) : (
                  <Empty>All finished work is on an invoice.</Empty>
                )}
              </Section>
              {others.length > 0 && (
                <Section title="Other customers">
                  <Customers of={others} />
                </Section>
              )}
              {customers.length === 0 && (
                <Empty action={<LinkButton to="customers/new">Add a customer</LinkButton>}>
                  An invoice needs a customer, and there are none yet.
                </Empty>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

function Customers({ of }: { of: { id: string; name: string; cents: number }[] }) {
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {({ id, name, cents }) => (
        <Row
          to={`invoices/new?customer=${id}`}
          title={name}
          end={cents > 0 ? <Money cents={cents} /> : undefined}
        />
      )}
    </Rows>
  );
}

interface ChooseWorkProps {
  customerId: string;
  /** Set when coming from a job: only its work is ticked. */
  jobId: string | null;
}

function ChooseWork({ customerId, jobId }: ChooseWorkProps) {
  const reading = invoicesApi.useQuery("work", { customerId });
  return (
    <Loaded from={reading}>
      {({ customerName, work }) => (
        <Page
          title={`Invoice for ${customerName}`}
          back={{ to: "invoices/new", label: "New invoice" }}
          about="Prices are before tax."
          narrow
        >
          <Choose {...{ customerId, jobId, work }} />
        </Page>
      )}
    </Loaded>
  );
}

function Choose({ customerId, jobId, work }: ChooseWorkProps & { work: Work[] }) {
  const add = invoicesApi.useAction("addInvoice", "Draft created");
  const [chosen, setChosen] = useState(() =>
    work.filter((item) => !jobId || item.jobId === jobId).map(({ ref }) => ref),
  );
  const cents = sum(work.filter(({ ref }) => chosen.includes(ref)).map((item) => item.cents));
  const isEmpty = chosen.length === 0;
  return (
    <>
      {work.length > 0 ? (
        <Section title="Work to bill">
          <WorkPicker {...{ work, chosen }} onChange={setChosen} />
        </Section>
      ) : (
        <Empty>This customer has no unbilled work. You can enter the lines yourself.</Empty>
      )}
      <ProblemNotice of={[add]} />
      <div className="actions">
        <ActionButton
          look="main"
          action={add}
          input={{ customerId, jobId, work: chosen.map((ref) => ({ ref })) }}
          onDone={({ id }) => goInstead(isEmpty ? `invoices/${id}/edit` : `invoices/${id}`)}
        >
          {isEmpty ? (
            "Create a blank invoice"
          ) : (
            <>
              Create a draft for <Money cents={cents} />
            </>
          )}
        </ActionButton>
        <LinkButton to="invoices">Cancel</LinkButton>
      </div>
    </>
  );
}
