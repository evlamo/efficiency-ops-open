import { DECIDED_ALONE } from "../../core/deciding.ts";
import { flag, id, optionalText, version } from "../../core/fields.ts";
import type { ApprovalAsk } from "../../core/links.ts";
import { refuse } from "../../core/refusal.ts";
import { blockFor, isAlone } from "./queries.ts";
import { type ApprovalsCtx, approvals, type Request, requestInput } from "./schema.ts";

export function addRequest(
  ctx: ApprovalsCtx,
  ask: Omit<ApprovalAsk, "ref"> & { about: string | null },
) {
  const request = ctx.tables.requests.add({
    sums: [],
    ...ask,
    currency: ctx.company.currency,
    askedBy: ctx.person.id,
    askedOn: ctx.today,
    state: "waiting",
    decidedBy: null,
    decidedOn: null,
    answer: "",
  });
  ctx.history(`approvals/${request.id}`, "Requested approval");
  return request;
}

export function closeAsWithdrawn(ctx: ApprovalsCtx, request: Request, why: string): void {
  ctx.tables.requests.change(request.id, { state: "withdrawn", answer: why });
  ctx.history(`approvals/${request.id}`, `Withdrawn: ${why}`);
}

export const actions = {
  ask: approvals.action({
    permission: "see",
    input: requestInput,
    run: (ctx, input) => ({ id: addRequest(ctx, { ...input, kind: "Request", about: null }).id }),
  }),

  decide: approvals.action({
    permission: "decide",
    input: {
      id: id("Request"),
      version: version(),
      approve: flag("Approve"),
      answer: optionalText("Note", { max: 500 }),
    },
    run(ctx, { id: requestId, version: seen, approve, answer }) {
      const request = ctx.tables.requests.get(requestId);
      const whyNot = blockFor(ctx, request);
      if (whyNot) refuse(request.state === "waiting" ? "forbidden" : "conflict", whyNot);
      if (!approve && !answer) {
        refuse("invalid", "Some fields need another look.", {
          answer: "Say why, so they know what to change.",
        });
      }
      const decided = { decidedBy: ctx.person.id, decidedOn: ctx.today, answer };
      const state = approve ? "approved" : "declined";
      ctx.tables.requests.change(requestId, { ...decided, state }, seen);
      const verb = approve ? "Approved" : "Declined";
      const alone = isAlone(ctx, request) ? `. ${DECIDED_ALONE}` : "";
      ctx.history(`approvals/${requestId}`, `${answer ? `${verb}: ${answer}` : verb}${alone}`);
      if (!request.about) return;
      const decision = { approved: approve, reason: answer, decidedBy: ctx.person.id };
      ctx.emit("approval.decided", { ref: request.about, ...decision });
    },
  }),

  withdraw: approvals.action({
    permission: "see",
    input: { id: id("Request"), version: version() },
    run(ctx, input) {
      const request = ctx.tables.requests.get(input.id);
      if (request.askedBy !== ctx.person.id) {
        refuse("forbidden", "Only the person who asked can withdraw this.");
      }
      if (request.state !== "waiting") refuse("conflict", "This request is already closed.");
      if (request.about)
        refuse("conflict", "This request belongs to another record. Change that record instead.");
      closeAsWithdrawn(ctx, ctx.tables.requests.get(input.id, input.version), "No longer needed");
    },
  }),
};
