import { taxedCents, totalsOf } from "../../../core/money.ts";
import {
  Form,
  finishedLines,
  LinkButton,
  Loaded,
  Notice,
  Page,
  TotalsList,
} from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { draftInput } from "../schema.ts";
import { invoicesApi } from "./api.ts";

export function DraftForm({ id }: PageProps) {
  const save = invoicesApi.useAction("saveDraft", "Draft saved");
  const reading = invoicesApi.useQuery("invoice", { id });
  return (
    <Loaded from={reading}>
      {({ invoice }) => {
        const back = { to: `invoices/${id}`, label: `Invoice for ${invoice.toName}` };
        if (invoice.state !== "draft") {
          return (
            <Page title="Edit invoice" back={back} narrow>
              <Notice tone="warn">
                This invoice was already sent, so it cannot be changed. Void it and make a new one
                if something is wrong.
              </Notice>
            </Page>
          );
        }
        const tax = { name: invoice.taxName, percent: invoice.taxPercent };
        return (
          <Page title={invoice.lines.length > 0 ? "Edit invoice" : "Add lines"} back={back}>
            <Form
              shape={draftInput}
              start={{ ...invoice, lines: invoice.lines.length > 0 ? invoice.lines : [{}] }}
              also={{ id, version: invoice.version }}
              action={save}
              submit="Save draft"
              cancel={<LinkButton to={`invoices/${id}`}>Cancel</LinkButton>}
              onDone={() => goInstead(`invoices/${id}`)}
              summary={({ lines }) => (
                <TotalsList
                  totals={totalsOf(finishedLines(lines), tax.percent)}
                  tax={tax}
                  taxed={taxedCents(finishedLines(lines))}
                />
              )}
            />
          </Page>
        );
      }}
    </Loaded>
  );
}
