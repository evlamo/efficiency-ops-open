import { useApp } from "../../../web/app-context.ts";
import { Badge, Empty, Loaded, Money, Row, Rows, useDayText } from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { STATE_TONES } from "../rules.ts";
import { expenses, STATES } from "../schema.ts";
import { expensesApi } from "./api.ts";
import { CostsFrame } from "./costs-page.tsx";

type Cost = NonNullable<ReturnType<typeof useEveryone>["data"]>[number];
const useEveryone = () => expensesApi.useQuery("all", {});

/** The office starts with everyone, because that is where costs wait for it. */
export function CostsPage({ params }: PageProps) {
  const { can } = useApp();
  const showsAll = params.get("show") !== "mine" && can(expenses, "office");
  return (
    <CostsFrame tab={showsAll ? "expenses?show=all" : "expenses?show=mine"}>
      {showsAll ? <Everyone /> : <Yours />}
    </CostsFrame>
  );
}

function Yours() {
  const reading = expensesApi.useQuery("mine", {});
  return (
    <Loaded from={reading}>
      {({ costs }) =>
        costs.length > 0 ? (
          <Costs of={costs} />
        ) : (
          <Empty>No expenses yet. Add one and take a photo of the receipt.</Empty>
        )
      }
    </Loaded>
  );
}

function Everyone() {
  const reading = useEveryone();
  return (
    <Loaded from={reading}>
      {(costs) =>
        costs.length > 0 ? (
          <Costs of={costs} withNames />
        ) : (
          <Empty>No expenses yet. Add the first one. What your team adds shows here too.</Empty>
        )
      }
    </Loaded>
  );
}

function aboutOf(cost: Cost, day: string, withNames: boolean): string {
  return [
    withNames && cost.personName,
    day,
    cost.paidBackOn && "reimbursed",
    cost.isBilled && "on an invoice",
  ]
    .filter(Boolean)
    .join(", ");
}

function Costs({ of, withNames = false }: { of: Cost[]; withNames?: boolean }) {
  const dayText = useDayText();
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(cost) => (
        <Row
          to={`expenses/${cost.id}`}
          title={cost.title}
          about={aboutOf(cost, dayText(cost.day), withNames)}
          state={<Badge tone={STATE_TONES[cost.state]}>{STATES[cost.state]}</Badge>}
          end={<Money cents={cost.amountCents} />}
        />
      )}
    </Rows>
  );
}
