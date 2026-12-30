import {
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  Loaded,
  Money,
  Page,
  ProblemNotice,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STATE_TONES } from "../rules.ts";
import { costInput, STATES } from "../schema.ts";
import { expensesApi } from "./api.ts";
import { CostButtons, CostNotice, useDecide } from "./cost-steps.tsx";

export type FoundCost = NonNullable<ReturnType<typeof expensesApi.useQuery<"cost">>["data"]>;

export function CostPage({ id }: PageProps) {
  const reading = expensesApi.useQuery("cost", { id });
  return <Loaded from={reading}>{(found) => <Cost {...found} />}</Loaded>;
}

function Cost(found: FoundCost) {
  const { cost, receipt, invoice } = found;
  const decide = useDecide();
  const dayText = useDayText();
  return (
    <Page
      title={cost.title}
      back={{ to: "expenses", label: "Expenses" }}
      state={<Badge tone={STATE_TONES[cost.state]}>{STATES[cost.state]}</Badge>}
      actions={<CostButtons found={found} decide={decide} />}
    >
      <ProblemNotice of={[decide]} />
      <CostNotice {...found} />
      <Columns side={<HistoryOf record={`expenses/${cost.id}`} />}>
        <Card>
          <Facts
            of={{
              Amount: <Money cents={cost.amountCents} />,
              "Paid by": cost.personName,
              "Paid with": costInput.paidWith.options?.[cost.paidWith],
              "Bought at": cost.paidTo,
              Date: dayText(cost.day),
              Job: cost.jobId && <a href={hrefTo(`jobs/${cost.jobId}`)}>{cost.jobName}</a>,
              "Customer pays": cost.jobId && customerPays(cost),
              Invoice: invoice ? (
                <a href={hrefTo(invoice.ref)}>{invoice.title}</a>
              ) : (
                cost.isBilled && "On an invoice"
              ),
              "Decided by": cost.decidedByName,
              Reason: cost.answer,
              Reimbursed: cost.paidBackOn && `${dayText(cost.paidBackOn)}, ${cost.paidBackByName}`,
            }}
          />
        </Card>
        <Section title="Receipt">
          {receipt ? (
            <img src={receipt} alt={`Receipt for ${cost.title}`} />
          ) : (
            <p className="soft">No photo was added.</p>
          )}
        </Section>
      </Columns>
    </Page>
  );
}

function customerPays({ charge, onTopOfPrice }: FoundCost["cost"]): string {
  if (!charge) return "No";
  return onTopOfPrice ? "Yes, on top of the fixed price" : "Yes";
}
