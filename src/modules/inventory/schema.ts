import { CURRENCIES } from "../../core/base/tables.ts";
import { type Ctx, defineSchema, type RowOf } from "../../core/contract.ts";
import {
  choice,
  day,
  flag,
  id,
  list,
  money,
  optional,
  optionalText,
  quantity,
  ref,
  text,
} from "../../core/fields.ts";
import { quoteLine } from "../../core/lines.ts";

/** The same limit as a line on a quote or invoice, because a used part becomes one. */
const { max: MAX_PRICE } = quoteLine.unitCents;

const UNITS = { each: "Pieces", ft: "Feet", m: "Meters", box: "Boxes" } as const;

export const MOVE_KINDS = { counted: "Counted", used: "Used", received: "Received" } as const;

export const ORDER_STATES = {
  waiting: "Waiting",
  approved: "On order",
  received: "Received",
  declined: "Declined",
  cancelled: "Canceled",
} as const;

export const partInput = {
  name: text("Part", { max: 120 }),
  code: optionalText("Part number", { max: 60 }),
  unit: choice("Unit", UNITS, "each"),
  warnAt: quantity("Reorder at", { min: 0, initial: 0 }),
  orderSize: quantity("Usual order"),
  costCents: money("Unit cost", { max: MAX_PRICE }),
  priceCents: money("Unit price", { max: MAX_PRICE }),
  taxable: flag("Taxable", true),
};

const { name, code, unit, ...partNumbers } = partInput;
export const newPartInput = {
  name,
  code,
  unit,
  onHand: quantity("How many do you have now?", { min: 0, initial: 0 }),
  ...partNumbers,
};

export const partDetails = { ...partInput, active: flag("In use", true) };

/** Lines in the history of parts and jobs, which field workers read too. */
const openReason = (label: string) =>
  text(label, {
    max: 300,
    hint: "Everyone can read this, including field workers. Leave prices out.",
  });

export const countInput = {
  counted: quantity("Counted", { min: 0, step: 100 }),
  reason: openReason("Why is it different?"),
};

export const undoInput = { reason: openReason("Why undo it?") };

export const usedPart = { partId: id("Part"), quantity: quantity("How many", { step: 100 }) };

export const useInput = {
  jobId: ref("Job", "jobs"),
  parts: list("Parts", usedPart, { min: 1, max: 30 }),
  charge: flag("Charge the customer", true),
};

export const receiveInput = { quantity: quantity("How many arrived?", { step: 100 }) };

export const cancelInput = { reason: text("Why cancel it?", { max: 300 }) };

export const orderInput = {
  partId: id("Part"),
  quantity: quantity("How many", { step: 100 }),
  unitCents: money("Unit cost", { max: MAX_PRICE }),
};

export const inventory = defineSchema({
  id: "inventory",
  name: "Inventory",
  summary: "Parts on hand, what each job used, and what to reorder.",
  order: 70,
  uses: ["customers", "jobs"],
  permissions: {
    see: { label: "See counts and use parts", roles: ["owner", "manager", "field"] },
    manage: { label: "Change prices and counts, and order", roles: ["owner", "manager"] },
  },
  settings: {},
  tables: {
    parts: partDetails,
    /** Everything that ever changed a count. How many are left is the sum of these. */
    moves: {
      partId: id("Part"),
      kind: choice("Kind", MOVE_KINDS, "used"),
      /** Negative when used. */
      change: quantity("Change", { min: -10_000_000 }),
      day: day("Day"),
      personId: ref("Who", "people"),
      jobId: optional(ref("Job", "jobs")),
      orderId: optional(id("Order")),
      /** Copied from the part when it is used, so a later price does not reach back. */
      unitCents: money("Price"),
      taxable: flag("Taxable"),
      charge: flag("Charge the customer", true),
      /** Billed on a fixed-price job too, on top of the price. Off when that price covers the part. */
      extra: flag("On top of a fixed price"),
      undone: flag("Undone"),
      reason: optionalText("Reason", { max: 300 }),
    },
    orders: {
      ...orderInput,
      currency: choice("Currency", CURRENCIES, "USD"),
      askedBy: ref("Requested by", "people"),
      state: choice("State", ORDER_STATES, "waiting"),
      /** Nobody, when the order was placed while Approvals was off. */
      decidedBy: optional(ref("Decided by", "people")),
      answer: optionalText("Reason", { max: 500 }),
    },
  },
});

export type InventoryCtx = Ctx<typeof inventory>;
export type Part = RowOf<typeof inventory, "parts">;
export type Move = RowOf<typeof inventory, "moves">;
export type Order = RowOf<typeof inventory, "orders">;
