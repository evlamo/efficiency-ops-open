import { formatDay, relativeDay } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Badge,
  Card,
  Columns,
  Facts,
  HistoryOf,
  Loaded,
  Money,
  Notice,
  Page,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import { decisionTone, STATE_TONES } from "../rules.ts";
import { KINDS, STATES } from "../schema.ts";
import { renewalsApi } from "./api.ts";
import { ContractSteps } from "./contract-steps.tsx";

export function ContractPage({ id }: PageProps) {
  const reading = renewalsApi.useQuery("contract", { id });
  return <Loaded from={reading}>{(found) => <Contract {...found} />}</Loaded>;
}

export type FoundContract = NonNullable<
  ReturnType<typeof renewalsApi.useQuery<"contract">>["data"]
>;

function Contract(found: FoundContract) {
  const { today } = useApp();
  const { contract, passedNote, lateNote } = found;
  const { cancelBy, termMonths, noticeDays, endsOn } = contract;
  const isActive = contract.state === "active";
  // Once the day has passed, the note above the facts says what happened on it.
  const comingUp = isActive && !passedNote && formatDay(contract.renewsOn, true);
  return (
    <Page
      title={contract.name}
      back={{ to: "renewals", label: "Renewals" }}
      state={
        contract.due ? (
          <Badge tone={decisionTone(contract, today)}>Needs a decision</Badge>
        ) : (
          <Badge tone={STATE_TONES[contract.state]}>{STATES[contract.state]}</Badge>
        )
      }
      actions={<ContractSteps {...found} />}
    >
      {isActive && lateNote && (
        <Notice tone="bad">{passedNote ? `${passedNote}. Keep it or cancel it.` : lateNote}</Notice>
      )}
      <Columns side={<HistoryOf record={`renewals/${contract.id}`} />}>
        <Card>
          <Facts
            of={{
              "Last day to cancel": isActive && (
                <>
                  <strong>{formatDay(cancelBy, true)}</strong>, {relativeDay(cancelBy, today)}
                </>
              ),
              "Ends on": endsOn && formatDay(endsOn, true),
              "Why it was canceled": contract.reason,
              "Cost per year": <Money cents={contract.yearlyCents} />,
              "Cost per term": (
                <>
                  <Money cents={contract.costCents} /> for {count(termMonths, "month")}
                </>
              ),
              "Renews on": contract.autoRenews && comingUp,
              "Expires on": !contract.autoRenews && comingUp,
              Notice: noticeDays > 0 && count(noticeDays, "day"),
              Type: KINDS[contract.kind],
              "How to cancel": contract.howToCancel,
            }}
          />
        </Card>
      </Columns>
    </Page>
  );
}

function count(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}
