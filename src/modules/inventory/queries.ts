import { id, optional, ref } from "../../core/fields.ts";
import {
  type Block,
  chargeCents,
  isOpen,
  onHand,
  orderCents,
  type Stock,
  stockOf,
  whyNotUndo,
} from "./rules.ts";
import { type InventoryCtx, inventory, type Move, type Order, type Part } from "./schema.ts";

export function stockFor(ctx: InventoryCtx, part: Part): Stock {
  const count = onHand(ctx.tables.moves.list({ partId: part.id }));
  return stockOf(part, count, openOrderFor(ctx, part.id));
}

/** Every part with its stock, low ones first, then by name. Reads each table once. */
export function allStock(ctx: InventoryCtx): { part: Part; stock: Stock }[] {
  const moves = Map.groupBy(ctx.tables.moves.list(), ({ partId }) => partId);
  const orders = new Map(
    ctx.tables.orders
      .list()
      .filter(isOpen)
      .map((order) => [order.partId, order]),
  );
  return ctx.tables.parts
    .list()
    .map((part) => ({
      part,
      stock: stockOf(part, onHand(moves.get(part.id) ?? []), orders.get(part.id)),
    }))
    .sort(
      (a, b) => Number(b.stock.low) - Number(a.stock.low) || a.part.name.localeCompare(b.part.name),
    );
}

export function openOrderFor(ctx: InventoryCtx, partId: string): Order | undefined {
  return ctx.tables.orders.list({ partId }).find(isOpen);
}

/** Counts and orders are numbers of one unit, so the unit is fixed once there is one. */
export function isUnitFixed(ctx: InventoryCtx, partId: string): boolean {
  return (
    ctx.tables.moves.list({ partId }).length > 0 || ctx.tables.orders.list({ partId }).length > 0
  );
}

export function undoBlockFor(ctx: InventoryCtx, move: Move): Block | null {
  return whyNotUndo(move, {
    personId: ctx.person.id,
    today: ctx.today,
    mayUndoAny: ctx.can("manage"),
    onInvoice: ctx.claims.holder(`inventory/${move.id}`) !== null,
  });
}

const isFixedPrice = (ctx: InventoryCtx, jobId: string | null): boolean =>
  jobId !== null && ctx.base.job(jobId).billing === "fixed";

/** A fixed price pays for the parts, unless the office charges them on top. */
export const isCoveredByQuote = (ctx: InventoryCtx, { jobId, extra }: Move): boolean =>
  !extra && isFixedPrice(ctx, jobId);

/** What everyone may know about a part. No prices. */
function presentPart({ id: partId, name, code, unit, warnAt, active }: Part, stock: Stock) {
  return { id: partId, name, code, unit, warnAt, active, ...stock };
}

function presentMove(ctx: InventoryCtx, move: Move) {
  const job = move.jobId ? ctx.base.job(move.jobId) : null;
  return {
    id: move.id,
    version: move.version,
    kind: move.kind,
    change: move.change,
    day: move.day,
    personName: ctx.base.person(move.personId).name,
    job: job && { id: job.id, title: `${job.number} ${job.title}` },
    undone: move.undone,
    reason: move.reason,
  };
}

function presentOrder(ctx: InventoryCtx, order: Order) {
  const part = ctx.tables.parts.get(order.partId);
  const isStuck = order.state === "waiting" && !ctx.links.approvals;
  return {
    ...order,
    partName: part.name,
    unit: part.unit,
    askedByName: ctx.base.person(order.askedBy).name,
    decidedByName: order.decidedBy ? ctx.base.person(order.decidedBy).name : "",
    totalCents: orderCents(order),
    note: isStuck
      ? "Its request is in Approvals, which is off. Cancel this and order again, or turn Approvals on."
      : "",
  };
}

/** What only the office gets with a part. */
function officeSideOfPart(ctx: InventoryCtx, part: Part) {
  const { version, orderSize, costCents, priceCents, taxable } = part;
  return {
    version,
    orderSize,
    costCents,
    priceCents,
    taxable,
    isUnitFixed: isUnitFixed(ctx, part.id),
    openOrderId: openOrderFor(ctx, part.id)?.id ?? null,
    /** False while Approvals is off: an order then counts as placed right away. */
    ordersNeedApproval: ctx.links.approvals !== undefined,
  };
}

/** What only the office gets with a use. */
function officeSideOfUse(ctx: InventoryCtx, use: Move) {
  const { version, unitCents, taxable, charge } = use;
  const invoiceRef = ctx.claims.holder(`inventory/${use.id}`);
  return {
    version,
    unitCents,
    taxable,
    charge,
    totalCents: chargeCents(use),
    invoiceRef,
    fixedPrice: isFixedPrice(ctx, use.jobId),
    coveredByQuote: isCoveredByQuote(ctx, use),
  };
}

export const queries = {
  parts: inventory.query({
    permission: "see",
    input: {},
    run: (ctx) => allStock(ctx).map(({ part, stock }) => presentPart(part, stock)),
  }),

  /** What the form for using parts has to know about the chosen job. */
  job: inventory.query({
    permission: "see",
    input: { jobId: optional(ref("Job", "jobs")) },
    run: (ctx, { jobId }) => (jobId ? { fixedPrice: isFixedPrice(ctx, jobId) } : null),
  }),

  /** A part, a use of one, or an order. The three share the address "inventory/ID". */
  record: inventory.query({
    permission: "see",
    input: { id: id("Record") },
    run(ctx, input) {
      const mayManage = ctx.can("manage");
      const part = ctx.tables.parts.find(input.id);
      if (part) {
        const moves = ctx.tables.moves.list({ partId: part.id }).reverse();
        return {
          type: "part" as const,
          part: presentPart(part, stockFor(ctx, part)),
          moves: moves.map((move) => presentMove(ctx, move)),
          office: mayManage ? officeSideOfPart(ctx, part) : null,
        };
      }
      const use = ctx.tables.moves.find(input.id);
      if (use?.kind === "used") {
        const { id: partId, name, unit } = ctx.tables.parts.get(use.partId);
        return {
          type: "use" as const,
          use: presentMove(ctx, use),
          part: { id: partId, name, unit },
          whyNotUndo: undoBlockFor(ctx, use)?.message ?? null,
          office: mayManage ? officeSideOfUse(ctx, use) : null,
        };
      }
      // For a field worker an order looks like it is not there.
      const order = ctx.tables.orders.get(mayManage ? input.id : "");
      return { type: "order" as const, order: presentOrder(ctx, order) };
    },
  }),

  orders: inventory.query({
    permission: "manage",
    input: {},
    run: (ctx) =>
      ctx.tables.orders
        .list()
        .reverse()
        .map((order) => presentOrder(ctx, order)),
  }),
};
