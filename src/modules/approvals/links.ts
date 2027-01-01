/* What Approvals adds to screens and modules it does not own. */
import type { Lists, OfferCode } from "../../core/contract.ts";
import type { RecordSummary } from "../../core/links.ts";
import { formatMoney } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import { addRequest, closeAsWithdrawn } from "./actions.ts";
import { blockFor, visibleRequests } from "./queries.ts";
import { STATE_TONES } from "./rules.ts";
import { type ApprovalsCtx, type approvals, type Request, STATES } from "./schema.ts";

const openAbout = (ctx: ApprovalsCtx, ref: string) =>
  ctx.tables.requests.list({ about: ref, state: "waiting" });

export const offers: OfferCode<typeof approvals, "approvals"> = {
  request(ctx, { ref, ...ask }) {
    if (openAbout(ctx, ref).length > 0) {
      refuse("conflict", "This is already waiting for approval.");
    }
    addRequest(ctx, { ...ask, about: ref });
  },

  renew(ctx, ref, { title, amountCents, reason }) {
    for (const request of openAbout(ctx, ref)) {
      const isSame = request.title === title && request.amountCents === amountCents;
      if (isSame && request.reason === reason) continue;
      ctx.tables.requests.change(request.id, { title, amountCents, reason });
      ctx.history(`approvals/${request.id}`, `The request changed: ${reason}`);
    }
  },

  withdraw(ctx, ref, why) {
    for (const request of openAbout(ctx, ref)) closeAsWithdrawn(ctx, request, why);
  },

  whyNotDecide: (ctx, { ref, ...ask }) => blockFor(ctx, { ...ask, about: ref, state: "waiting" }),

  waitingFor(ctx, moduleId) {
    return ctx.tables.requests
      .list({ state: "waiting" })
      .flatMap(({ about }) => (about?.startsWith(`${moduleId}/`) ? [about] : []));
  },
};

function summarize(request: Request): RecordSummary {
  return {
    ref: `approvals/${request.id}`,
    title: request.title,
    state: STATES[request.state],
    tone: STATE_TONES[request.state],
    day: request.decidedOn,
    amountCents: request.amountCents,
    currency: request.currency,
  };
}

export const lists: Lists<typeof approvals> = {
  attention: (ctx) =>
    ctx.tables.requests
      .list({ state: "waiting" })
      .filter((request) => blockFor(ctx, request) === null)
      .map((request) => {
        const who = ctx.base.person(request.askedBy).name;
        const amount = formatMoney(request.amountCents, request.currency);
        const showsAmount = request.amountCents > 0 && !request.title.includes(amount);
        return {
          ref: `approvals/${request.id}`,
          text: showsAmount ? `${request.title}, ${amount}` : request.title,
          detail: `Waiting for approval. Requested by ${who}`,
          tone: "warn",
        };
      }),

  figures(ctx) {
    const waiting = visibleRequests(ctx).filter(({ state }) => state === "waiting");
    const others = waiting.filter((request) => blockFor(ctx, request) !== null).length;
    return [{ label: "Waiting for someone else", value: others, kind: "count", path: "approvals" }];
  },

  guide(ctx) {
    const request = ctx.tables.requests.list({ about: "pipeline/harbor-hallways" })[0];
    if (!request || !ctx.can("decideAny")) return [];
    return [
      {
        order: 10,
        text: "Dana wants to give a big discount. Approve or decline it",
        path: `approvals/${request.id}`,
        done: request.state !== "waiting",
      },
    ];
  },

  describe(ctx, id) {
    const request = visibleRequests(ctx).find((visible) => visible.id === id);
    return request ? summarize(request) : null;
  },
};
