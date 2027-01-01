import { flag, id, quantity, version } from "../../core/fields.ts";
import { formatHundredths } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import { isUnitFixed, openOrderFor, stockFor, undoBlockFor } from "./queries.ts";
import { amountOf, chargeChoice, countOf, isOpen, ON_INVOICE, orderCents } from "./rules.ts";
import {
  cancelInput,
  countInput,
  type InventoryCtx,
  inventory,
  type Move,
  newPartInput,
  type Order,
  orderInput,
  type Part,
  partDetails,
  receiveInput,
  undoInput,
  useInput,
} from "./schema.ts";

const refTo = (record: Pick<Part | Move | Order, "id">) => `inventory/${record.id}`;

function getInUse(ctx: InventoryCtx, partId: string): Part {
  const part = ctx.tables.parts.get(partId);
  if (!part.active) refuse("conflict", "This part is no longer in use. Pick another.");
  return part;
}

type NewMove = Pick<Move, "partId" | "kind" | "change"> & Partial<Move>;

function addMove(ctx: InventoryCtx, move: NewMove): Move {
  return ctx.tables.moves.add({
    day: ctx.today,
    personId: ctx.person.id,
    jobId: null,
    orderId: null,
    unitCents: 0,
    taxable: false,
    charge: false,
    extra: false,
    undone: false,
    reason: "",
    ...move,
  });
}

/** Field workers read the history of parts and jobs, so no line there names a price. */
function tellPartAndJob(ctx: InventoryCtx, use: Move, line: string): void {
  ctx.history(`inventory/${use.partId}`, line);
  if (use.jobId) ctx.history(`jobs/${use.jobId}`, line);
}

/** Words about an order may name its price, so only the order itself has them. Field workers never see it. */
export function tellPartAndOrder(
  ctx: InventoryCtx,
  order: Order,
  line: string,
  reason: string,
): void {
  ctx.history(`inventory/${order.partId}`, line);
  ctx.history(refTo(order), reason ? `${line}: ${reason}` : line);
}

export const actions = {
  addPart: inventory.action({
    permission: "manage",
    input: newPartInput,
    run(ctx, { onHand: count, ...values }) {
      const part = ctx.tables.parts.add({ ...values, active: true });
      if (count > 0) addMove(ctx, { partId: part.id, kind: "counted", change: count });
      ctx.history(refTo(part), `Added the part, ${countOf(count, part)} on hand`);
      return { id: part.id };
    },
  }),

  editPart: inventory.action({
    permission: "manage",
    input: { ...partDetails, id: id("Part"), version: version() },
    run(ctx, { id: partId, version: seen, ...values }) {
      const before = ctx.tables.parts.get(partId);
      if (values.unit !== before.unit && isUnitFixed(ctx, partId)) {
        refuse("invalid", "Some fields need another look.", {
          unit: "This part was already counted this way. Add a new part instead.",
        });
      }
      if (!values.active && openOrderFor(ctx, partId)) {
        refuse("conflict", "Close the open order for this part first.");
      }
      const part = ctx.tables.parts.change(partId, values, seen);
      const use = part.active ? "in use" : "no longer in use";
      ctx.history(
        refTo(part),
        part.active === before.active ? "Changed the part details" : `Marked the part as ${use}`,
      );
    },
  }),

  use: inventory.action({
    permission: "see",
    input: useInput,
    run(ctx, { jobId, parts, charge }) {
      const isOffice = ctx.can("manage");
      if (!charge && !isOffice) refuse("forbidden", "The office decides what is charged.");
      const job = ctx.base.job(jobId);
      if (job.state === "cancelled") {
        refuse("conflict", "This job was canceled, so you cannot use parts on it.");
      }
      // On a fixed price only the office can charge more, so what the field takes is covered by it.
      const choice = chargeChoice(job, charge && (isOffice || job.billing !== "fixed"));
      const wanted = new Map<string, number>();
      for (const { partId, quantity: count } of parts) {
        wanted.set(partId, (wanted.get(partId) ?? 0) + count);
      }
      for (const [partId, count] of wanted) {
        const part = getInUse(ctx, partId);
        const { onHand } = stockFor(ctx, part);
        if (count > onHand) {
          const left = countOf(onHand, part);
          refuse(
            "conflict",
            `${part.name}: only ${left} left. Use fewer, or ask the office to count again.`,
          );
        }
        const { priceCents: unitCents, taxable } = part;
        const price = { unitCents, taxable, ...choice };
        const use = addMove(ctx, { partId, kind: "used", change: -count, jobId, ...price });
        tellPartAndJob(ctx, use, `Used ${amountOf(count, part)}`);
      }
    },
  }),

  undoUse: inventory.action({
    permission: "see",
    input: { ...undoInput, id: id("Use"), version: version() },
    run(ctx, { id: moveId, version: seen, reason }) {
      const use = ctx.tables.moves.get(moveId);
      const block = undoBlockFor(ctx, use);
      if (block) refuse(block.kind, block.message);
      ctx.tables.moves.change(moveId, { undone: true, reason }, seen);
      const amount = amountOf(-use.change, ctx.tables.parts.get(use.partId));
      tellPartAndJob(ctx, use, `Put back ${amount}: ${reason}`);
    },
  }),

  setCharge: inventory.action({
    permission: "manage",
    input: { id: id("Use"), version: version(), charge: flag("Charge the customer") },
    run(ctx, { id: moveId, version: seen, charge }) {
      const use = ctx.tables.moves.get(moveId);
      if (use.kind !== "used" || use.undone) refuse("conflict", "There is nothing to charge here.");
      if (ctx.claims.holder(refTo(use))) refuse(ON_INVOICE.kind, ON_INVOICE.message);
      const job = ctx.base.job(use.jobId ?? "");
      ctx.tables.moves.change(moveId, chargeChoice(job, charge), seen);
      const amount = amountOf(-use.change, ctx.tables.parts.get(use.partId));
      tellPartAndJob(ctx, use, `The customer ${charge ? "pays" : "does not pay"} for ${amount}`);
    },
  }),

  count: inventory.action({
    permission: "manage",
    input: { ...countInput, partId: id("Part"), seen: quantity("Shown", { min: 0 }) },
    run(ctx, { partId, counted, seen, reason }) {
      const part = ctx.tables.parts.get(partId);
      const { onHand } = stockFor(ctx, part);
      if (seen !== onHand) {
        const now = countOf(onHand, part);
        refuse(
          "conflict",
          `The count changed while you had this open. It is now ${now}. Check again.`,
        );
      }
      if (counted === onHand) {
        refuse("invalid", "Some fields need another look.", {
          counted: "This is the same as the current count.",
        });
      }
      addMove(ctx, { partId, kind: "counted", change: counted - onHand, reason });
      const line = `Counted ${countOf(counted, part)}, it was ${countOf(onHand, part)}`;
      ctx.history(refTo(part), `${line}: ${reason}`);
    },
  }),

  order: inventory.action({
    permission: "manage",
    input: orderInput,
    run(ctx, input) {
      const part = getInUse(ctx, input.partId);
      if (openOrderFor(ctx, part.id)) {
        refuse("conflict", "There is already an open order for this part.");
      }
      const { approvals } = ctx.links;
      const { onHand } = stockFor(ctx, part);
      const order = ctx.tables.orders.add({
        ...input,
        currency: ctx.company.currency,
        askedBy: ctx.person.id,
        state: approvals ? "waiting" : "approved",
        decidedBy: null,
        answer: "",
      });
      const title = amountOf(order.quantity, part);
      if (approvals) {
        tellPartAndOrder(ctx, order, `Requested an order for ${title}`, "");
        approvals.request({
          ref: refTo(order),
          kind: "Reorder",
          title,
          amountCents: orderCents(order),
          reason: `${countOf(onHand, part)} left, reorder at ${formatHundredths(part.warnAt)}`,
        });
      } else {
        const nobodyAsked = "Approvals was off, so no approval was needed";
        tellPartAndOrder(ctx, order, `Ordered ${title}. ${nobodyAsked}`, "");
      }
      return { id: order.id };
    },
  }),

  /** An order arrives once. When fewer came, the order still closes and the rest is ordered again. */
  receive: inventory.action({
    permission: "manage",
    input: { ...receiveInput, id: id("Order"), version: version() },
    run(ctx, { id: orderId, version: seen, quantity: count }) {
      const order = ctx.tables.orders.get(orderId);
      if (order.state === "waiting") refuse("conflict", "This order is not approved yet.");
      if (!isOpen(order)) refuse("conflict", "This order is closed.");
      const part = ctx.tables.parts.get(order.partId);
      addMove(ctx, { partId: part.id, kind: "received", change: count, orderId });
      ctx.tables.orders.change(orderId, { state: "received" }, seen);
      const ordered = `, ${formatHundredths(order.quantity)} were ordered`;
      const line = `Received ${amountOf(count, part)}${count === order.quantity ? "" : ordered}`;
      tellPartAndOrder(ctx, order, line, "");
    },
  }),

  cancelOrder: inventory.action({
    permission: "manage",
    input: { ...cancelInput, id: id("Order"), version: version() },
    run(ctx, { id: orderId, version: seen, reason }) {
      const order = ctx.tables.orders.get(orderId);
      if (!isOpen(order)) refuse("conflict", "This order is closed.");
      ctx.links.approvals?.withdraw(refTo(order), "The order was canceled");
      ctx.tables.orders.change(orderId, { state: "cancelled", answer: reason }, seen);
      const title = amountOf(order.quantity, ctx.tables.parts.get(order.partId));
      tellPartAndOrder(ctx, order, `Canceled the order for ${title}`, reason);
    },
  }),
};
