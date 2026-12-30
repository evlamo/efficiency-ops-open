import { text } from "../../../core/fields.ts";
import { AskButton, Empty, Money, Row, Rows, Section, useDayText } from "../../../web/kit/index.ts";
import { METHODS } from "../schema.ts";
import { invoicesApi } from "./api.ts";
import type { Found } from "./invoice.tsx";

export function Payments({ payments, invoice }: Pick<Found, "payments" | "invoice">) {
  const dayText = useDayText();
  const undo = invoicesApi.useAction("undoPayment", "Payment undone");
  if (payments.length === 0) {
    return (
      <Section title="Payments">
        <Empty>No payments yet.</Empty>
      </Section>
    );
  }
  return (
    <Section title="Payments">
      <Rows of={payments} keyOf={({ id }) => id}>
        {({ id, amountCents, method, note, paidOn, canUndo, undoes }) => (
          <Row
            title={<Money cents={amountCents} />}
            about={[dayText(paidOn), undoes ? "Undone" : METHODS[method], note]
              .filter(Boolean)
              .join(", ")}
            state={
              canUndo && (
                <AskButton
                  label="Undo"
                  title={`Undo the payment from ${dayText(paidOn)}`}
                  look="quiet"
                  about="The payment and the undo both stay in the list, so your records are complete."
                  shape={{ reason: text("What went wrong?", { max: 300 }) }}
                  also={{ id, version: invoice.version }}
                  action={undo}
                  submit="Undo payment"
                  cancelLabel="Keep the payment"
                  danger
                />
              )
            }
          />
        )}
      </Rows>
    </Section>
  );
}
