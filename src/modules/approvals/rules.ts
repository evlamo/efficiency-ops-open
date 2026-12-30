/* Who may decide what. No reading or writing here. */
import type { Tone } from "../../core/links.ts";
import type { Request } from "./schema.ts";

export const STATE_TONES = {
  waiting: "warn",
  approved: "good",
  declined: "bad",
  withdrawn: "neutral",
} as const satisfies Record<Request["state"], Tone>;

export interface Decider {
  personId: string;
  mayDecide: boolean;
  mayDecideAny: boolean;
  limitCents: number;
  /** Nobody but the one who asked has a role that may decide. */
  askedByOnlyDecider: boolean;
  /** The one who asked is the only owner, so nobody else could ever decide above the limit. */
  askedByOnlyOwner: boolean;
  /** Name of the module the request came from, when that module is off. */
  sourceOff: string | null;
}

/** Why this person cannot decide the request, in words for the screen. Null when they can. */
export function whyNotDecide(
  request: Pick<Request, "state" | "askedBy" | "amountCents">,
  decider: Decider,
): string | null {
  if (request.state !== "waiting") return "This request is already closed.";
  if (request.askedBy === decider.personId && !decider.askedByOnlyDecider) {
    return "You asked for this, so someone else has to decide.";
  }
  if (!decider.mayDecide) return "An office manager or owner has to decide this.";
  if (decider.sourceOff) return `Turn on ${decider.sourceOff} to decide this. It came from there.`;
  const overLimit = request.amountCents > decider.limitCents;
  if (overLimit && !decider.mayDecideAny && !decider.askedByOnlyOwner) {
    return "This is above your limit, so an owner has to decide.";
  }
  return null;
}
