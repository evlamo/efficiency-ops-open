/* Who a quote or invoice is from, kept on it from the moment it is sent. */
import { CURRENCIES } from "./base/tables.ts";
import type { Company } from "./contract.ts";
import { choice, longText, text } from "./fields.ts";
import { Refusal } from "./refusal.ts";

export const senderFields = {
  fromName: text("Company name"),
  fromAddress: longText("Company address"),
  fromPhone: text("Company phone"),
  fromEmail: text("Company email"),
  currency: choice("Currency", CURRENCIES, "USD"),
} as const;

/** The company as it is now. The logo is not kept: a copy on every invoice would be too large. */
export const senderOf = ({ name, address, phone, email, currency }: Company) => ({
  fromName: name,
  fromAddress: address,
  fromPhone: phone,
  fromEmail: email,
  currency,
});

/** The record version covers all its own fields, including every line. The other
 * versions cover the recipient and company (including its logo). Include the day
 * and the printed module settings, which can change without touching any record. */
export function reviewOf(
  ctx: { company: Company; today: string; base: { customer(id: string): { version: number } } },
  paper: { id: string; version: number; customerId: string },
  terms: string,
  days?: number,
) {
  const customer = ctx.base.customer(paper.customerId);
  return JSON.stringify([
    paper.id,
    paper.version,
    customer.version,
    ctx.company.version,
    ctx.today,
    terms,
    days,
  ]);
}

export const reviewField = text("Paper reviewed", { max: 5000 });

export function reviewAgain(kind: "invoice" | "quote", total?: string): never {
  const now = total ? ` to ${total}` : "";
  throw new Refusal(
    "conflict",
    `This ${kind} changed${now}, so review it again before marking it as sent.`,
    {},
    { isStale: true },
  );
}

/** For the history of a paper that was sent before it kept these itself. */
export const keptNow = (what: string, { name, currency }: Company) =>
  `Kept the ${what} that Settings had on this day: ${name}, ${currency}`;
