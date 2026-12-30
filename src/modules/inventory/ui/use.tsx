import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  AskButton,
  Badge,
  Card,
  Facts,
  LinkButton,
  Money,
  Notice,
  Page,
  ProblemNotice,
  useDayText,
} from "../../../web/kit/index.ts";
import { hrefTo } from "../../../web/router.ts";
import { amountOf } from "../rules.ts";
import { undoInput } from "../schema.ts";
import { type FoundUse, inventoryApi } from "./api.ts";

export function UsePage({ use, part, whyNotUndo, office }: FoundUse) {
  const { isOn } = useApp();
  const dayText = useDayText();
  const undo = inventoryApi.useAction("undoUse", "Undone. The count went back up");
  const setCharge = inventoryApi.useAction("setCharge", "Saved");
  const { id, undone, job } = use;
  const invoice = office?.invoiceRef;
  const mayCharge = office && !undone && !invoice;
  const isCharged = office?.charge && !office.coveredByQuote;
  return (
    <Page
      title={amountOf(-use.change, part)}
      back={{ to: `inventory/${part.id}`, label: part.name }}
      state={<Badge tone="neutral">{undone ? "Undone" : "Used"}</Badge>}
      actions={
        <>
          {whyNotUndo === null && (
            <AskButton
              label="Undo"
              about="The parts go back on the shelf, and the count goes up again."
              shape={undoInput}
              also={{ id, version: use.version }}
              action={undo}
              submit="Undo"
            />
          )}
          {mayCharge && (
            <ActionButton
              action={setCharge}
              input={{ id, version: office.version, charge: !isCharged }}
            >
              {isCharged ? "Do not charge the customer" : "Charge the customer"}
            </ActionButton>
          )}
        </>
      }
      narrow
    >
      <ProblemNotice of={[setCharge]} />
      {whyNotUndo && !undone && (
        <Notice
          tone="neutral"
          action={
            invoice &&
            isOn(invoice.split("/")[0] ?? "") && (
              <LinkButton to={invoice}>Open the invoice</LinkButton>
            )
          }
        >
          {whyNotUndo}
        </Notice>
      )}
      <Card>
        <Facts
          of={{
            Job: job && <a href={hrefTo(`jobs/${job.id}`)}>{job.title}</a>,
            "Used by": use.personName,
            Day: dayText(use.day),
            ...(office && {
              "Unit price": <Money cents={office.unitCents} />,
              "Customer pays": !undone && <CustomerPays {...office} />,
            }),
            "Why undone": use.reason,
          }}
        />
      </Card>
    </Page>
  );
}

function CustomerPays(office: NonNullable<FoundUse["office"]>) {
  if (office.coveredByQuote) return "Nothing extra. This job has a fixed price";
  if (!office.charge) return "Nothing. Not charged";
  return (
    <>
      <Money cents={office.totalCents} />
      {office.taxable && " plus tax"}
      {office.fixedPrice && ", on top of the fixed price"}
    </>
  );
}
