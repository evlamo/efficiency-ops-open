import { formatMoney } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  Empty,
  Loaded,
  Money,
  Notice,
  ProblemNotice,
  Row,
  Rows,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import { OWN_PAY_BACK, PAYING_ALONE } from "../rules.ts";
import { expensesApi } from "./api.ts";
import { CostsFrame } from "./costs-page.tsx";

type Person = NonNullable<ReturnType<typeof useOwed>["data"]>[number];
type PayBack = ReturnType<typeof usePayBack>;
const useOwed = () => expensesApi.useQuery("toPayBack", {});
const usePayBack = () => expensesApi.useAction("payBack", "Marked as reimbursed");

export function PayBackPage() {
  const reading = useOwed();
  const payBack = usePayBack();
  return (
    <CostsFrame tab="expenses/payback">
      <ProblemNotice of={[payBack]} />
      <Loaded from={reading}>
        {(people) =>
          people.length > 0 ? (
            people.map((person) => <Owed key={person.personId} person={person} payBack={payBack} />)
          ) : (
            <Empty>No one is waiting to be reimbursed.</Empty>
          )
        }
      </Loaded>
    </CostsFrame>
  );
}

function Owed({ person, payBack }: { person: Person; payBack: PayBack }) {
  const { company } = useApp();
  const dayText = useDayText();
  const { name, costs, totalCents, isMine, mayPay } = person;
  return (
    <Section
      title={name}
      action={
        mayPay && (
          <ActionButton
            action={payBack}
            input={{ costs: costs.map(({ id, version }) => ({ id, version })) }}
          >
            Mark {formatMoney(totalCents, company.currency)} as reimbursed
          </ActionButton>
        )
      }
    >
      {isMine && (
        <Notice tone={mayPay ? "warn" : "neutral"}>{mayPay ? PAYING_ALONE : OWN_PAY_BACK}</Notice>
      )}
      <Rows of={costs} keyOf={({ id }) => id}>
        {(cost) => (
          <Row
            to={`expenses/${cost.id}`}
            title={cost.title}
            about={cost.hasReceipt ? dayText(cost.day) : `${dayText(cost.day)}, no receipt`}
            end={<Money cents={cost.amountCents} />}
          />
        )}
      </Rows>
    </Section>
  );
}
