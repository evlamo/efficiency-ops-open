import {
  Badge,
  Card,
  Columns,
  Empty,
  Facts,
  HistoryOf,
  LinkButton,
  Money,
  Page,
  Row,
  Rows,
  Section,
  useDayText,
} from "../../../web/kit/index.ts";
import { countOf, partState } from "../rules.ts";
import type { FoundPart } from "./api.ts";
import { CountButton } from "./count-button.tsx";

export function PartPage(found: FoundPart) {
  const { part, moves, office } = found;
  const { state, tone } = partState(part, part);
  const uses = moves.filter(({ kind }) => kind === "used");
  return (
    <Page
      title={part.name}
      back={{ to: "inventory", label: "Inventory" }}
      state={<Badge tone={tone}>{state}</Badge>}
      actions={<PartSteps {...found} />}
    >
      <Columns side={<HistoryOf record={`inventory/${part.id}`} />}>
        <Card>
          <Facts
            of={{
              "On hand": countOf(part.onHand, part),
              "Reorder at": countOf(part.warnAt, part),
              "Part number": part.code,
              ...(office && {
                "Usual order": countOf(office.orderSize, part),
                "Unit cost": <Money cents={office.costCents} />,
                "Unit price": (
                  <>
                    <Money cents={office.priceCents} />
                    {office.taxable && " plus tax"}
                  </>
                ),
              }),
            }}
          />
        </Card>
        <Section title="Used on jobs">
          {uses.length > 0 ? (
            <Uses of={uses} part={part} />
          ) : (
            <Empty>No job has used this part yet.</Empty>
          )}
        </Section>
      </Columns>
    </Page>
  );
}

function PartSteps({ part, office }: FoundPart) {
  const reordersFirst = part.low && office !== null;
  return (
    <>
      {part.active && (
        <LinkButton to={`inventory/use?part=${part.id}`} look={reordersFirst ? "plain" : "main"}>
          Use parts
        </LinkButton>
      )}
      {office?.openOrderId && (
        <LinkButton to={`inventory/${office.openOrderId}`}>Open the order</LinkButton>
      )}
      {office && !office.openOrderId && part.active && (
        <LinkButton to={`inventory/order?part=${part.id}`} look={reordersFirst ? "main" : "plain"}>
          Reorder
        </LinkButton>
      )}
      {office && <CountButton part={part} />}
      {office && <LinkButton to={`inventory/${part.id}/edit`}>Edit</LinkButton>}
    </>
  );
}

function Uses({ of, part }: { of: FoundPart["moves"]; part: FoundPart["part"] }) {
  const dayText = useDayText();
  return (
    <Rows of={of} keyOf={({ id }) => id}>
      {({ id, job, personName, day, undone, change }) => (
        <Row
          to={`inventory/${id}`}
          title={job?.title}
          about={`${personName}, ${dayText(day)}`}
          state={undone && <Badge tone="neutral">Undone</Badge>}
          end={countOf(-change, part)}
        />
      )}
    </Rows>
  );
}
