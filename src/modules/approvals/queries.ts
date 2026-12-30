import { someoneElseCanDecide } from "../../core/deciding.ts";
import { id } from "../../core/fields.ts";
import { whyNotDecide } from "./rules.ts";
import { type ApprovalsCtx, approvals, type Request } from "./schema.ts";

/** The one who asked decides alone only when nobody else could. */
export function isAlone(ctx: ApprovalsCtx, { askedBy }: Pick<Request, "askedBy">): boolean {
  const { roles } = approvals.permissions.decide;
  return askedBy === ctx.person.id && !someoneElseCanDecide(ctx.base.people(), roles, askedBy);
}

type Asked = Pick<Request, "about" | "askedBy" | "amountCents" | "state">;

export function blockFor(ctx: ApprovalsCtx, request: Asked): string | null {
  const sourceId = request.about?.split("/")[0];
  const source = ctx.modules.find((module) => module.id === sourceId);
  const owners = ctx.base.people().filter(({ role, active }) => role === "owner" && active);
  return whyNotDecide(request, {
    personId: ctx.person.id,
    mayDecide: ctx.can("decide"),
    mayDecideAny: ctx.can("decideAny"),
    limitCents: ctx.settings.managerLimitCents,
    askedByOnlyDecider: isAlone(ctx, request),
    askedByOnlyOwner: owners.length === 1 && owners[0]?.id === request.askedBy,
    sourceOff: source && !source.on ? source.name : null,
  });
}

/** People who may decide see every request. Everyone else sees their own. */
export function visibleRequests(ctx: ApprovalsCtx): Request[] {
  const where = ctx.can("decide") ? {} : { askedBy: ctx.person.id };
  return ctx.tables.requests.list(where).reverse();
}

function present(ctx: ApprovalsCtx, request: Request) {
  const names = new Map(ctx.base.people().map((person) => [person.id, person.name]));
  return {
    ...request,
    askedByName: names.get(request.askedBy) ?? "",
    decidedByName: names.get(request.decidedBy ?? "") ?? "",
    isMine: request.askedBy === ctx.person.id,
    isAlone: isAlone(ctx, request),
    whyNot: blockFor(ctx, request),
  };
}

export const queries = {
  requests: approvals.query({
    permission: "see",
    ownMoney: true,
    input: {},
    run: (ctx) => visibleRequests(ctx).map((request) => present(ctx, request)),
  }),

  request: approvals.query({
    permission: "see",
    ownMoney: true,
    input: { id: id("Request") },
    run(ctx, input) {
      // Going through the visible ones makes someone else's request look like it is not there.
      const visible = visibleRequests(ctx).some((request) => request.id === input.id);
      const request = ctx.tables.requests.get(visible ? input.id : "");
      return {
        request: present(ctx, request),
        about: request.about ? ctx.collect.describe(request.about) : null,
      };
    },
  }),
};
