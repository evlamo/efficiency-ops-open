/* What can be done with an invoice right now, the next step first. */
import type { ReactNode } from "react";
import { text } from "../../../core/fields.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  ActionButton,
  AskButton,
  LinkButton,
  Notice,
  PrintButton,
  ProblemNotice,
} from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import { paymentInput } from "../schema.ts";
import { invoicesApi } from "./api.ts";
import type { Found } from "./invoice.tsx";

type Steps = Pick<Found, "invoice" | "review" | "blocked">;
type InvoiceOnly = Pick<Found, "invoice">;

/** The buttons for the page head, and what to know before pressing them. */
export function useInvoiceSteps({ invoice, review, blocked }: Steps): {
  buttons: ReactNode;
  notes: ReactNode;
} {
  const send = invoicesApi.useAction("sendInvoice", "Marked as sent");
  if (invoice.state === "sent")
    return { buttons: <SentSteps invoice={invoice} />, notes: <ProblemNotice of={[send]} /> };
  if (invoice.state === "void") {
    const isVoid =
      "This invoice is void. The work on it can go on a new invoice. The reason is in the history.";
    return { buttons: null, notes: <Notice tone="neutral">{isVoid}</Notice> };
  }
  const { id, version, lines, balance } = invoice;
  if (lines.length === 0) return { buttons: <EmptySteps invoice={invoice} />, notes: null };
  const { totalCents } = balance;
  return {
    buttons: (
      <>
        <ActionButton look="main" action={send} input={{ id, version, totalCents, review }}>
          Mark as sent
        </ActionButton>
        <LinkButton to={`invoices/${id}/edit`}>Edit</LinkButton>
        <DeleteDraft invoice={invoice} />
      </>
    ),
    notes: (
      <>
        <ProblemNotice of={[send]} />
        {blocked ? (
          !send.problem && <Notice tone="warn">This draft cannot be sent. {blocked}</Notice>
        ) : (
          <Notice tone="neutral">
            When you mark it as sent, it gets the next number and is locked. Then print it or save
            it as a PDF, and send it yourself: this app does not send email.
          </Notice>
        )}
      </>
    ),
  };
}

function EmptySteps({ invoice }: InvoiceOnly) {
  return (
    <>
      <LinkButton to={`invoices/${invoice.id}/edit`} look="main">
        Add lines
      </LinkButton>
      <DeleteDraft invoice={invoice} />
    </>
  );
}

function DeleteDraft({ invoice: { id, version } }: InvoiceOnly) {
  const remove = invoicesApi.useAction("deleteDraft", "Draft deleted");
  return (
    <AskButton
      label="Delete draft"
      about="The work on it can go on another invoice."
      shape={{}}
      also={{ id, version }}
      action={remove}
      submit="Delete draft"
      cancelLabel="Keep the draft"
      danger
      onDone={() => goInstead("invoices?show=drafts")}
    />
  );
}

function SentSteps({ invoice: { id, version, balance } }: InvoiceOnly) {
  const { today } = useApp();
  const pay = invoicesApi.useAction("recordPayment", "Payment recorded");
  const cancel = invoicesApi.useAction("voidInvoice", "Invoice voided");
  return (
    <>
      {balance.owedCents > 0 && (
        <AskButton
          label="Record a payment"
          look="main"
          shape={paymentInput}
          start={{ amountCents: balance.owedCents, paidOn: today }}
          suggests
          also={{ id, version }}
          action={pay}
          submit="Record payment"
        />
      )}
      <PrintButton />
      {balance.paidCents === 0 && (
        <AskButton
          label="Void invoice"
          about="It keeps its number and stays in the list, but it is no longer owed. This cannot be undone."
          shape={{ reason: text("Why void it?", { max: 300 }) }}
          also={{ id, version }}
          action={cancel}
          submit="Void invoice"
          cancelLabel="Keep the invoice"
          danger
        />
      )}
    </>
  );
}
