import { Refusal } from "../../core/refusal.ts";
import { workOn } from "./rules.ts";
import type { Invoice, InvoicesCtx } from "./schema.ts";

/** Read the agreement itself. This also covers drafts from before the update and
 * work added after the draft was started. Claims prevent reopening that deal. */
export function currencyProblem(ctx: InvoicesCtx, ref: string) {
  const agreed = ctx.collect.currencyOf(ref);
  const current = ctx.company.currency;
  if (!agreed || agreed === current) return null;
  const back =
    ctx.person.role === "owner"
      ? `In Settings, switch back to ${agreed}`
      : `Ask an owner to switch back to ${agreed}`;
  const revise = ctx.claims.holder(ref)
    ? "Delete the draft first to reopen the deal"
    : "Reopen the deal";
  return `The agreed price is in ${agreed}, but Settings uses ${current}. ${back} to bill this price. ${revise} if you need to send a new quote in ${current}.`;
}

export function draftProblem(ctx: InvoicesCtx, lines: Invoice["lines"]) {
  for (const ref of workOn(lines)) {
    const why = currencyProblem(ctx, ref);
    if (why) return why;
  }
  return null;
}

export function checkCurrency(ctx: InvoicesCtx, lines: Invoice["lines"]) {
  const why = draftProblem(ctx, lines);
  if (why) throw new Refusal("conflict", why, {}, { isStale: true });
}
