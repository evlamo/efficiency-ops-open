/* Seven contracts: two to decide now, three for later, one kept and one cancelled. */
import type { Sample } from "../../core/contract.ts";
import { addDays } from "../../core/days.ts";

interface SampleContract {
  id: string;
  name: string;
  kind: string;
  costCents: number;
  termMonths: number;
  /** Days from today, or from Monday on a weekend. */
  renewsIn: number;
  noticeDays: number;
  autoRenews?: boolean;
  howToCancel: string;
}

const CONTRACTS: SampleContract[] = [
  {
    id: "renew-books",
    name: "Bookkeeping software",
    kind: "software",
    costCents: 540_00,
    termMonths: 12,
    renewsIn: 24,
    noticeDays: 14,
    howToCancel: "Log in as the owner, then Billing, then Cancel plan.",
  },
  {
    id: "renew-calendar",
    name: "Old calendar app",
    kind: "software",
    costCents: 89_00,
    termMonths: 1,
    renewsIn: 12,
    noticeDays: 0,
    howToCancel: "Log in, then Account, then Close account.",
  },
  {
    id: "renew-vans",
    name: "Insurance for four vans",
    kind: "insurance",
    costCents: 9840_00,
    termMonths: 12,
    renewsIn: 75,
    noticeDays: 30,
    howToCancel: "Email the broker and ask for written confirmation.",
  },
  {
    id: "renew-liability",
    name: "Liability insurance",
    kind: "insurance",
    costCents: 6300_00,
    termMonths: 12,
    renewsIn: 50,
    noticeDays: 0,
    autoRenews: false,
    howToCancel: "It ends on its own. Call the broker for a new policy.",
  },
  {
    id: "renew-shop",
    name: "Shop lease",
    kind: "lease",
    costCents: 24_000_00,
    termMonths: 12,
    renewsIn: 200,
    noticeDays: 90,
    howToCancel: "Send a signed letter to the landlord.",
  },
  {
    id: "renew-alarm",
    name: "Fire alarm monitoring",
    kind: "service",
    costCents: 420_00,
    termMonths: 12,
    renewsIn: 10,
    noticeDays: 0,
    howToCancel: "Call the number on the panel by the front door.",
  },
  {
    id: "renew-phones",
    name: "Second phone plan",
    kind: "service",
    costCents: 110_00,
    termMonths: 1,
    renewsIn: 40,
    noticeDays: 30,
    howToCancel: "Call customer service and write down who you talked to.",
  },
];

/** Each contract starts at version 1. */
export const sample: Sample = (t) => [
  ...CONTRACTS.map(({ id, renewsIn, autoRenews = true, ...contract }, index) => ({
    day: t.workday(-30),
    time: `09:${String(index * 5).padStart(2, "0")}`,
    by: "rosa",
    run: "renewals.add",
    input: { ...contract, autoRenews, renewsOn: addDays(t.workday(0), renewsIn) },
    as: id,
  })),
  {
    day: t.workday(-5),
    time: "11:00",
    by: "rosa",
    run: "renewals.cancel",
    input: {
      id: "renew-phones",
      version: 1,
      endsOn: addDays(t.workday(0), 40),
      reason: "No one used it",
    },
  },
  {
    day: t.workday(-3),
    time: "10:30",
    by: "dana",
    run: "renewals.keep",
    input: { id: "renew-alarm", version: 1, costCents: 420_00 },
  },
];
