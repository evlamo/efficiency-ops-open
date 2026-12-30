/* Who may do what with a cost. No reading or writing here. */
import type { Job } from "../../core/contract.ts";
import type { Tone } from "../../core/links.ts";
import type { RefusalKind } from "../../core/refusal.ts";
import type { Cost } from "./schema.ts";

export const STATE_TONES = {
  waiting: "warn",
  approved: "good",
  declined: "bad",
  cancelled: "neutral",
} as const satisfies Record<Cost["state"], Tone>;

/** Why something cannot be done, in words for the screen. */
export interface No {
  kind: RefusalKind;
  message: string;
}

const no = (kind: RefusalKind, message: string): No => ({ kind, message });

export const OWN_PAY_BACK = "Someone else has to reimburse your own expenses.";
/** On the screen and in the history when the only person in the office pays back their own cost. */
export const PAYING_ALONE =
  "No one else here can reimburse you, so you can. The history will show that.";
export const PAID_ALONE = "No one else could do this";

export const refTo = (cost: Pick<Cost, "id">): string => `expenses/${cost.id}`;

/** Someone in the office who wants to decide a cost or pay it back. */
export interface Actor {
  personId: string;
  /** Nobody else is in the office. The one case where people may handle their own costs. */
  isAlone: boolean;
}

const mustLeaveIt = (cost: Pick<Cost, "personId">, { personId, isAlone }: Actor): boolean =>
  cost.personId === personId && !isAlone;

/** The one place that says who in the office may decide a cost. Null when this person may. */
export function whyNotDecide(
  cost: Pick<Cost, "state" | "personId">,
  actor: Actor,
  isInApprovals: boolean,
): No | null {
  if (cost.state !== "waiting")
    return no("conflict", "This expense was already approved or declined.");
  if (mustLeaveIt(cost, actor)) {
    return no("forbidden", "This is your own expense, so someone else has to approve it.");
  }
  if (isInApprovals)
    return no("conflict", "This is waiting in Approvals. Approve or decline it there.");
  return null;
}

/** A closed or billed cost stays as it is. */
export function whyNotChange(cost: Pick<Cost, "state">, isBilled: boolean): No | null {
  if (cost.state === "declined" || cost.state === "cancelled") {
    return no("conflict", "This expense is already closed.");
  }
  if (!isBilled) return null;
  return no(
    "conflict",
    "This is on an invoice, so it cannot change. Void or delete that invoice first.",
  );
}

export function whyNotCancel(
  cost: Pick<Cost, "state" | "paidBackOn">,
  isOffice: boolean,
  isBilled: boolean,
): No | null {
  if (cost.state === "approved" && !isOffice) {
    return no("forbidden", "This is already approved. Only the office can cancel it.");
  }
  const whyNot = whyNotChange(cost, isBilled);
  if (whyNot) return whyNot;
  return cost.paidBackOn
    ? no("conflict", "This was reimbursed. Undo the reimbursement before you cancel it.")
    : null;
}

export function isOwed(cost: Pick<Cost, "state" | "paidWith" | "paidBackOn">): boolean {
  return cost.state === "approved" && cost.paidWith === "own" && cost.paidBackOn === null;
}

export function whyNotPayBack(
  cost: Pick<Cost, "state" | "paidWith" | "paidBackOn" | "personId">,
  actor: Actor,
): No | null {
  if (mustLeaveIt(cost, actor)) {
    return no("forbidden", OWN_PAY_BACK);
  }
  if (isOwed(cost)) return null;
  return no("conflict", "Some of these can no longer be reimbursed. Check the list and try again.");
}

/** Undoing your own would put you back on the list, to be paid a second time. */
export function whyNotUndoPayBack(
  cost: Pick<Cost, "paidBackOn" | "personId">,
  actor: Actor,
): No | null {
  if (!cost.paidBackOn) return no("conflict", "This was not reimbursed.");
  if (!mustLeaveIt(cost, actor)) return null;
  return no("forbidden", "This is your own expense, so someone else has to undo it.");
}

interface JobChoice {
  job: Pick<Job, "state" | "billing"> | null;
  charge: boolean;
  /** False when the cost was already on this job. */
  isNewJob: boolean;
  isOffice: boolean;
}

/** What is wrong with the chosen job, by field. Empty when it is fine. */
export function jobProblems(choice: JobChoice): Record<string, string> {
  const { job, charge, isNewJob, isOffice } = choice;
  if (!job) {
    return charge ? { charge: "Pick a job first. The customer comes from the job." } : {};
  }
  if (isNewJob && job.state === "cancelled") {
    return { jobId: "This job was canceled. Pick another." };
  }
  if (charge && job.billing === "fixed" && !isOffice) {
    return { charge: "This job has a fixed price, so only the office can charge extra." };
  }
  return {};
}
