/* What can be done with a deal right now, the next step first. */
import type { ReactNode } from "react";
import { text } from "../../../core/fields.ts";
import { formatHundredths } from "../../../core/money.ts";
import {
  ActionButton,
  AskButton,
  LinkButton,
  Notice,
  PrintButton,
  ProblemNotice,
} from "../../../web/kit/index.ts";
import { isOpen, type SendStep } from "../rules.ts";
import { pipelineApi } from "./api.ts";
import type { FoundDeal } from "./deal.tsx";

/** The buttons for the page head, and what to know before pressing them. */
export function useDealSteps(found: FoundDeal): { buttons: ReactNode; notes: ReactNode } {
  const { deal, sendStep, discountLimit } = found;
  const { id, version } = deal;
  const send = pipelineApi.useAction("sendQuote", "Marked as sent");
  const win = pipelineApi.useAction("winDeal", "Deal won. A job was added");
  const lose = pipelineApi.useAction("loseDeal", "Marked as lost");
  const reopen = pipelineApi.useAction("reopenDeal", "Deal reopened");
  const ask = pipelineApi.useAction("askForDiscount", "Approval requested");

  const askFor = (label: string, look?: "main") => (
    <AskButton
      label={label}
      look={look}
      about={`Discounts above ${formatHundredths(discountLimit)}% need approval first.`}
      shape={{ reason: text("Why this discount?", { max: 500 }) }}
      also={{ id, version }}
      action={ask}
      submit="Request approval"
    />
  );
  const change = (look?: "main") => (
    <LinkButton to={`pipeline/${id}/quote`} look={look}>
      Edit quote
    </LinkButton>
  );

  const toSend: Partial<Record<SendStep, ReactNode>> = {
    write: (
      <LinkButton to={`pipeline/${id}/quote`} look="main">
        Write the quote
      </LinkButton>
    ),
    ready: (
      <>
        <ActionButton look="main" action={send} input={{ id, version, review: found.review }}>
          Mark as sent
        </ActionButton>
        {change()}
      </>
    ),
    ask: (
      <>
        {askFor("Request approval", "main")}
        {change()}
      </>
    ),
    waiting: change(),
    declined: (
      <>
        {change("main")}
        {askFor("Request again")}
      </>
    ),
    ownerOnly: change("main"),
  };
  const about: Partial<Record<SendStep, string>> = {
    ready:
      "When you mark it as sent, it gets a number and today's date. Then print it or save it as a PDF, and send it yourself: this app does not send email.",
    ask: `A discount above ${formatHundredths(discountLimit)}% needs approval before this can go out.`,
    waiting: "The discount is waiting for approval. Changing the quote withdraws that request.",
    declined:
      "The discount was declined. Lower it, or request approval again with a better reason.",
    ownerOnly: "Only an owner can send a discount this big. Lower it, or ask an owner to send it.",
  };

  const buttons = (
    <>
      {deal.stage === "new" && toSend[sendStep]}
      {deal.stage === "quoted" && (
        <>
          <ActionButton look="main" action={win} input={{ id, version }}>
            Mark as won
          </ActionButton>
          {change()}
        </>
      )}
      {deal.quoteNumber && deal.stage !== "new" && <PrintButton />}
      {isOpen(deal) ? (
        <>
          <LinkButton to={`pipeline/${id}/edit`}>Edit</LinkButton>
          <AskButton
            label="Mark as lost"
            about="It moves to Lost. You can reopen it if they change their mind."
            shape={{ reason: text("Why was it lost?", { max: 300 }) }}
            also={{ id, version }}
            action={lose}
            submit="Mark as lost"
            cancelLabel="Keep the deal"
            danger
          />
        </>
      ) : (
        <AskButton
          label="Reopen"
          about={deal.jobId ? "Its job will be canceled until the deal is won again." : undefined}
          shape={{ reason: text("Why reopen it?", { max: 300 }) }}
          also={{ id, version }}
          action={reopen}
          submit="Reopen"
        />
      )}
    </>
  );
  const notes = (
    <>
      <ProblemNotice of={[send, win]} />
      {deal.stage === "new" && about[sendStep] && (
        <Notice tone={sendStep === "declined" ? "bad" : sendStep === "ready" ? "neutral" : "warn"}>
          {about[sendStep]}
        </Notice>
      )}
    </>
  );
  return { buttons, notes };
}
