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
import { STATE_TONES } from "../rules.ts";
import { approvals, STATES } from "../schema.ts";
import { approvalsApi } from "./api.ts";

type Request = NonNullable<ReturnType<typeof useRequests>["data"]>[number];
const useRequests = () => approvalsApi.useQuery("requests", {});

export function RequestsPage({ params }: PageProps) {
  const show = params.get("show") ?? "waiting";
  const reading = useRequests();
  return (
    <Page
      title="Approvals"
      actions={
        <LinkButton to="approvals/new" look="main">
          New request
        </LinkButton>
      }
    >
      <Loaded from={reading}>
        {(requests) => {
          const waiting = requests.filter(({ state }) => state === "waiting");
          const closed = requests.filter(({ state }) => state !== "waiting");
          const tabs = [
            { to: "approvals?show=waiting", name: "Waiting", count: waiting.length },
            { to: "approvals?show=closed", name: "Closed", count: closed.length },
          ];
          return (
            <>
              <Tabs label="Requests" tabs={tabs} current={`approvals?show=${show}`} />
              {show === "closed" ? <Closed requests={closed} /> : <Waiting requests={waiting} />}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}

function Waiting({ requests }: { requests: Request[] }) {
  const { can } = useApp();
  const forMe = requests.filter(({ whyNot }) => whyNot === null);
  const forOthers = requests.filter(({ whyNot }) => whyNot !== null);
  return (
    <>
      {can(approvals, "decide") && (
        <Section title="Waiting for you">
          {forMe.length > 0 ? <Requests of={forMe} /> : <Empty>Nothing is waiting for you.</Empty>}
        </Section>
      )}
      {forOthers.length > 0 && (
        <Section title="Waiting for someone else">
          <Requests of={forOthers} />
        </Section>
      )}
      {!can(approvals, "decide") && forOthers.length === 0 && (
        <Empty>
          You have no open requests. Need a tool, a class or a day off? Press New request.
        </Empty>
      )}
    </>
  );
}

function Closed({ requests }: { requests: Request[] }) {
  return requests.length > 0 ? (
    <Requests of={requests} />
  ) : (
    <Empty>No decisions yet. They are kept here, with who made them.</Empty>
  );
}

function Requests({ of }: { of: Request[] }) {
  const dayText = useDayText();
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {(request) => (
        <Row
          to={`approvals/${request.id}`}
          title={request.title}
          about={`${request.askedByName}, ${dayText(request.askedOn)}`}
          state={
            request.state !== "waiting" && (
              <Badge tone={STATE_TONES[request.state]}>{STATES[request.state]}</Badge>
            )
          }
          end={
            request.amountCents > 0 ? (
              <Money cents={request.amountCents} currency={request.currency} />
            ) : (
              ""
            )
          }
        />
      )}
    </Rows>
  );
}
