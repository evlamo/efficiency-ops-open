/* What is true about parts, uses and orders. No reading or writing here. */
import type { Job } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";
import type { Tone } from "../../core/links.ts";
import { formatHundredths, lineCents, sum } from "../../core/money.ts";
import type { RefusalKind } from "../../core/refusal.ts";
import { type Move, ORDER_STATES, type Order, type Part } from "./schema.ts";

const UNIT_WORDS = {
  each: { one: "", many: "" },
  ft: { one: " foot", many: " feet" },
  m: { one: " meter", many: " meters" },
  box: { one: " box", many: " boxes" },
} as const satisfies Record<Part["unit"], { one: string; many: string }>;

/** "3", "40 feet". */
export function countOf(quantity: number, { unit }: Pick<Part, "unit">): string {
  return formatHundredths(quantity) + UNIT_WORDS[unit][quantity === 100 ? "one" : "many"];
}

/** "3 x 20 amp breaker", "40 feet of 12-2 cable". */
export function amountOf(quantity: number, part: Pick<Part, "unit" | "name">): string {
  return `${countOf(quantity, part)} ${part.unit === "each" ? "x" : "of"} ${part.name}`;
}

/** "20 amp breaker", "12-2 cable, feet": says what one is on an invoice line. */
export function lineName(part: Pick<Part, "unit" | "name">): string {
  return part.unit === "each" ? part.name : `${part.name},${UNIT_WORDS[part.unit].many}`;
}

/** How many are left. Never stored anywhere, so it cannot differ from what happened. */
export function onHand(moves: readonly Pick<Move, "change" | "undone">[]): number {
  return sum(moves.filter(({ undone }) => !undone).map(({ change }) => change));
}

export interface Stock {
  onHand: number;
  onOrder: boolean;
  /** True while that order still waits for a yes. */
  orderWaits: boolean;
  /** Time to reorder. A part that is already on order is not low. */
  low: boolean;
}

export function stockOf(
  part: Pick<Part, "active" | "warnAt">,
  count: number,
  order: Pick<Order, "state"> | undefined,
): Stock {
  const onOrder = order !== undefined;
  const orderWaits = order?.state === "waiting";
  return {
    onHand: count,
    onOrder,
    orderWaits,
    low: part.active && !onOrder && count <= part.warnAt,
  };
}

export function partState(
  part: Pick<Part, "active">,
  { onOrder, orderWaits, low }: Stock,
): { state: string; tone: Tone } {
  if (!part.active) return { state: "Not in use", tone: "neutral" };
  if (orderWaits) return { state: "Order waiting", tone: "info" };
  if (onOrder) return { state: ORDER_STATES.approved, tone: "info" };
  return low ? { state: "Low", tone: "warn" } : { state: "In stock", tone: "good" };
}

/**
 * How the choice to charge is saved. On a fixed price, a part that is not charged is covered by that
 * price. It counts again when the job goes back to hours and parts, because nothing else pays for it.
 */
export function chargeChoice(
  { billing }: Pick<Job, "billing">,
  charge: boolean,
): Pick<Move, "charge" | "extra"> {
  return { charge: charge || billing === "fixed", extra: charge };
}

/** Only a job from a deal has a quote. Time says it in the same words. */
export const coveredText = ({ sourceRef }: Pick<Job, "sourceRef">) =>
  sourceRef ? "Covered by the quote" : "Fixed price";

/** What the customer pays for a use, before tax. */
export function chargeCents(use: Move): number {
  if (use.undone || !use.charge) return 0;
  return lineCents({ ...use, quantity: -use.change });
}

export interface Block {
  kind: RefusalKind;
  message: string;
}

export const ON_INVOICE: Block = {
  kind: "conflict",
  message: "This is on an invoice, so it cannot change. Void or delete that invoice first.",
};

/** Why this person cannot undo it, in words for the screen. Null when they can. */
export function whyNotUndo(
  move: Pick<Move, "kind" | "undone" | "personId" | "day">,
  by: { personId: string; today: Day; mayUndoAny: boolean; onInvoice: boolean },
): Block | null {
  if (move.kind !== "used" || move.undone) {
    return { kind: "conflict", message: "There is nothing to undo here." };
  }
  const ownFromToday = move.personId === by.personId && move.day === by.today;
  if (!ownFromToday && !by.mayUndoAny) {
    return { kind: "forbidden", message: "Ask the office to undo this." };
  }
  return by.onInvoice ? ON_INVOICE : null;
}

export const ORDER_TONES = {
  waiting: "warn",
  approved: "info",
  received: "good",
  declined: "bad",
  cancelled: "neutral",
} as const satisfies Record<Order["state"], Tone>;

export function isOpen({ state }: Pick<Order, "state">): boolean {
  return state === "waiting" || state === "approved";
}

export function orderCents({ quantity, unitCents }: Pick<Order, "quantity" | "unitCents">): number {
  return lineCents({ quantity, unitCents, taxable: false });
}
