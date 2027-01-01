/* What Inventory adds to screens and modules it does not own. */
import type { Listeners, Lists } from "../../core/contract.ts";
import type { Attention, RecordSummary } from "../../core/links.ts";
import { tellPartAndOrder } from "./actions.ts";
import { allStock, isCoveredByQuote, stockFor } from "./queries.ts";
import {
  amountOf,
  chargeCents,
  countOf,
  coveredText,
  lineName,
  ORDER_TONES,
  orderCents,
  partState,
} from "./rules.ts";
import {
  type InventoryCtx,
  inventory,
  type Move,
  ORDER_STATES,
  type Order,
  type Part,
} from "./schema.ts";

const lowParts = (ctx: InventoryCtx) => allStock(ctx).filter(({ stock }) => stock.low);

/** Orders whose request sits in Approvals while that is off, so nobody can answer it. */
function stuckOrders(ctx: InventoryCtx): Attention[] {
  if (ctx.links.approvals) return [];
  return ctx.tables.orders.list({ state: "waiting" }).map((order) => ({
    ref: `inventory/${order.id}`,
    text: amountOf(order.quantity, ctx.tables.parts.get(order.partId)),
    detail: "This order is waiting for approval, and Approvals is off",
    tone: "warn",
  }));
}

function summarizePart(ctx: InventoryCtx, part: Part): RecordSummary {
  return {
    ref: `inventory/${part.id}`,
    title: part.name,
    ...partState(part, stockFor(ctx, part)),
  };
}

function summarizeUse(ctx: InventoryCtx, use: Move): RecordSummary {
  const summary: RecordSummary = {
    ref: `inventory/${use.id}`,
    title: amountOf(-use.change, ctx.tables.parts.get(use.partId)),
    state: use.undone ? "Undone" : "Used",
    tone: "neutral",
    day: use.day,
  };
  if (!ctx.can("manage") || use.undone) return summary;
  // An amount here would look like something extra to pay.
  if (isCoveredByQuote(ctx, use))
    return { ...summary, state: coveredText(ctx.base.job(use.jobId ?? "")) };
  if (!use.charge) return { ...summary, state: "Not charged" };
  return { ...summary, amountCents: chargeCents(use) };
}

function summarizeOrder(ctx: InventoryCtx, order: Order): RecordSummary {
  const title = amountOf(order.quantity, ctx.tables.parts.get(order.partId));
  return {
    ref: `inventory/${order.id}`,
    title,
    fullTitle: `Order for ${title}`,
    state: ORDER_STATES[order.state],
    tone: ORDER_TONES[order.state],
    amountCents: orderCents(order),
    currency: order.currency,
  };
}

const usesOn = (ctx: InventoryCtx, jobId: string) =>
  ctx.tables.moves.list({ jobId, kind: "used", undone: false });

export const lists: Lists<typeof inventory> = {
  currencyAmounts(ctx) {
    const parts = ctx.tables.parts.list();
    // Even after billing or undoing a use, its own page shows the unit price.
    const uses = ctx.tables.moves.list({ kind: "used" });
    return [
      ...parts.map(({ id, costCents }) => ({ kind: "Part costs", id, cents: costCents })),
      ...parts.map(({ id, priceCents }) => ({ kind: "Part prices", id, cents: priceCents })),
      ...uses.map((use) => ({
        kind:
          !use.undone &&
          use.charge &&
          !isCoveredByQuote(ctx, use) &&
          !ctx.claims.holder(`inventory/${use.id}`)
            ? "Unbilled part uses"
            : "Other part uses",
        id: use.id,
        cents: use.unitCents,
      })),
    ];
  },

  attention(ctx) {
    if (!ctx.can("manage")) return [];
    const low: Attention[] = lowParts(ctx).map(({ part, stock }) => ({
      ref: `inventory/${part.id}`,
      text: `Low stock: ${part.name}`,
      detail: `${countOf(stock.onHand, part)} left`,
      tone: "warn",
    }));
    return [...stuckOrders(ctx), ...low];
  },

  related(ctx, to) {
    if (!("jobId" in to)) return { records: [] };
    const records = usesOn(ctx, to.jobId).map((use) => summarizeUse(ctx, use));
    if (ctx.base.job(to.jobId).state === "cancelled") return { records };
    return { records, start: { label: "Use parts", path: `inventory/use?job=${to.jobId}` } };
  },

  billable: (ctx, customerId) =>
    ctx.base
      .jobs({ customerId })
      .flatMap((job) => usesOn(ctx, job.id))
      .filter((use) => use.charge && use.unitCents > 0)
      .map((use) => ({
        ref: `inventory/${use.id}`,
        jobId: use.jobId,
        description: lineName(ctx.tables.parts.get(use.partId)),
        quantity: -use.change,
        unitCents: use.unitCents,
        taxable: use.taxable,
        coveredByQuote: !use.extra,
      })),

  guide(ctx) {
    const [job] = ctx.base.jobs({ sourceRef: "pipeline/willow-lighting" });
    if (!job) return [];
    return [
      {
        order: 60,
        text: "Use parts on the job",
        path: `inventory/use?job=${job.id}`,
        done: usesOn(ctx, job.id).length > 0,
      },
    ];
  },

  describe(ctx, id) {
    const part = ctx.tables.parts.find(id);
    if (part) return summarizePart(ctx, part);
    const move = ctx.tables.moves.find(id);
    if (move?.kind === "used") return summarizeUse(ctx, move);
    const order = ctx.can("manage") ? ctx.tables.orders.find(id) : undefined;
    return order ? summarizeOrder(ctx, order) : null;
  },
};

export const on: Listeners<typeof inventory> = {
  "approval.decided"(ctx, { ref, approved, reason, decidedBy }) {
    const [moduleId, id = ""] = ref.split("/");
    const order = moduleId === inventory.id ? ctx.tables.orders.find(id) : undefined;
    if (order?.state !== "waiting") return;
    const state = approved ? "approved" : "declined";
    ctx.tables.orders.change(id, { state, decidedBy, answer: reason });
    const title = amountOf(order.quantity, ctx.tables.parts.get(order.partId));
    tellPartAndOrder(ctx, order, `The order for ${title} was ${state}`, reason);
  },

  /** While Approvals was off, orders may have been cancelled. Clear requests nobody needs. */
  "module.on"(ctx) {
    const { approvals } = ctx.links;
    const waiting = approvals?.waitingFor(inventory.id) ?? [];
    for (const ref of waiting) {
      const order = ctx.tables.orders.find(ref.split("/")[1] ?? "");
      if (order?.state !== "waiting") approvals?.withdraw(ref, "No longer needed");
    }
  },
};
