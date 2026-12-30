import { relativeDay } from "../../../core/days.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Badge,
  Empty,
  LinkButton,
  Loaded,
  Money,
  Page,
  Row,
  Rows,
  Section,
  Tabs,
  useDayText,
} from "../../../web/kit/index.ts";
import type { PageProps } from "../../../web/screens.ts";
import type { ContractFacts } from "../queries.ts";
import { decisionTone } from "../rules.ts";
import { renewalsApi } from "./api.ts";

export function ContractsPage({ params }: PageProps) {
  const show = params.get("show") ?? "active";
  const reading = renewalsApi.useQuery("contracts", {});
  return (
    <Page
      title="Renewals"
      actions={
        <LinkButton to="renewals/new" look="main">
          New contract
        </LinkButton>
      }
    >
      <Loaded from={reading}>
        {({ contracts, yearlyCents }) => {
          if (contracts.length === 0) {
            return (
              <Empty>Nothing here yet. Start with the software you pay for every month.</Empty>
            );
          }
          const active = contracts.filter(({ state }) => state === "active");
          const cancelled = contracts.filter(({ state }) => state === "cancelled");
          const tabs = [
            { to: "renewals?show=active", name: "Active", count: active.length },
            { to: "renewals?show=cancelled", name: "Canceled", count: cancelled.length },
          ];
          return (
            <>
              <Tabs label="Contracts" tabs={tabs} current={`renewals?show=${show}`} />
              {show === "cancelled" ? (
                <Cancelled contracts={cancelled} />
              ) : (
                <Active contracts={active} yearlyCents={yearlyCents} />
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

function Active({ contracts, yearlyCents }: { contracts: ContractFacts[]; yearlyCents: number }) {
  const due = contracts.filter((contract) => contract.due);
  const later = contracts.filter((contract) => !contract.due);
  return (
    <>
      <p>
        <strong>
          <Money cents={yearlyCents} />
        </strong>{" "}
        a year in total
        {contracts.some(({ ranOut }) => ranOut) && ", not counting expired contracts"}
      </p>
      <Section title="Needs a decision" action={<YearLabel />}>
        {due.length > 0 ? <Contracts of={due} /> : <Empty>Nothing to decide right now.</Empty>}
      </Section>
      {later.length > 0 && (
        <Section title="Later" action={<YearLabel />}>
          <Contracts of={later} />
        </Section>
      )}
    </>
  );
}

function Cancelled({ contracts }: { contracts: ContractFacts[] }) {
  if (contracts.length === 0) return <Empty>No canceled contracts.</Empty>;
  return (
    <Section title="Canceled" action={<YearLabel />}>
      <Contracts of={contracts} />
    </Section>
  );
}

/** Says what the amounts below it are. */
function YearLabel() {
  return <span className="soft small">Cost per year</span>;
}

function Contracts({ of }: { of: ContractFacts[] }) {
  const { today } = useApp();
  const dayText = useDayText();
  function when({ endsOn, ranOut, renewsOn, cancelBy }: ContractFacts) {
    if (endsOn) return `${endsOn < today ? "Ended" : "Ends"} on ${dayText(endsOn)}`;
    return ranOut ? `Expired on ${dayText(renewsOn)}` : `Last day to cancel ${dayText(cancelBy)}`;
  }
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(contract) => (
        <Row
          to={`renewals/${contract.id}`}
          title={contract.name}
          about={when(contract)}
          state={contract.due && <TimeLeft contract={contract} />}
          end={<Money cents={contract.yearlyCents} />}
        />
      )}
    </Rows>
  );
}

/** How long there is left to cancel. */
function TimeLeft({ contract }: { contract: ContractFacts }) {
  const { today } = useApp();
  return (
    <Badge tone={decisionTone(contract, today)}>{relativeDay(contract.cancelBy, today)}</Badge>
  );
}
