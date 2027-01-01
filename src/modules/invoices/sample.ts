/*
 * Six invoices, one per state. The work for Tom and Ivy Novak and for Old Mill
 * Brewing is left unbilled on purpose, so a visitor has something to bill.
 */
import type { Sample, SampleStep } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";

type SampleLine = [description: string, quantity: number, unitCents: number, taxable: boolean];

const start = (
  as: string,
  day: Day,
  customerId: string,
  work: { ref: string; shownCents: number }[] = [],
): SampleStep => ({
  day,
  time: "13:10",
  by: "dana",
  run: "invoices.addInvoice",
  input: { customerId, jobId: null, work },
  as,
});

const write = (id: string, day: Day, lines: SampleLine[], note = ""): SampleStep => ({
  day,
  time: "13:25",
  by: "dana",
  run: "invoices.saveDraft",
  input: {
    id,
    version: 1,
    dueDays: 14,
    note,
    lines: lines.map(([description, quantity, unitCents, taxable]) => ({
      description,
      quantity,
      unitCents,
      taxable,
      workRef: null,
      jobId: null,
    })),
  },
});

/** A draft starts at version 1. Each step sends the version it finds, as a page would. */
const send = (id: string, day: Day, version: number, totalCents: number): SampleStep => ({
  day,
  time: "13:40",
  by: "dana",
  run: "invoices.sendInvoice",
  input: { id, version, totalCents },
});

const pay = (
  id: string,
  day: Day,
  version: number,
  { amountCents, check }: { amountCents: number; check: string },
): SampleStep => ({
  day,
  time: "16:05",
  by: "dana",
  run: "invoices.recordPayment",
  input: { id, version, amountCents, paidOn: day, method: "check", note: check },
});

export const sample: Sample = (t) => [
  start("garcia-charger-bill", t.workday(-28), "garcia", [
    { ref: "pipeline/garcia-charger", shownCents: 160_400 },
  ]),
  send("garcia-charger-bill", t.workday(-28), 1, 1_673_80),
  pay("garcia-charger-bill", t.workday(-20), 2, { amountCents: 1_673_80, check: "2207" }),

  start("harbor-callout-bill", t.workday(-25), "harbor"),
  write("harbor-callout-bill", t.workday(-25), [
    ["Emergency visit: no power in the elevator room", 100, 180_00, false],
    ["Labor, one electrician", 350, 95_00, false],
    ["Contactor and fuses", 100, 146_50, true],
  ]),
  send("harbor-callout-bill", t.workday(-25), 2, 668_89),

  start("brightside-service-bill", t.workday(-8), "brightside"),
  write("brightside-service-bill", t.workday(-8), [
    ["Spring service for three heating units", 300, 165_00, false],
    ["Filters", 600, 18_00, true],
  ]),
  send("brightside-service-bill", t.workday(-8), 2, 610_29),
  pay("brightside-service-bill", t.workday(-4), 3, { amountCents: 300_00, check: "581" }),

  start("library-lamps-bill", t.workday(-6), "library"),
  write("library-lamps-bill", t.workday(-6), [
    ["Replace lights in the reading room", 400, 95_00, false],
    ["LED tubes", 2400, 14_50, true],
  ]),
  send("library-lamps-bill", t.workday(-6), 2, 751_49),

  start("cafe-callout-double", t.workday(-5), "cedar"),
  write("cafe-callout-double", t.workday(-5), [["Check the outdoor outlets", 100, 95_00, false]]),
  send("cafe-callout-double", t.workday(-5), 2, 95_00),
  {
    day: t.workday(-4),
    time: "09:20",
    by: "dana",
    run: "invoices.voidInvoice",
    input: { id: "cafe-callout-double", version: 3, reason: "We promised to do this for free" },
  },

  start("harbor-exit-signs-bill", t.workday(-1), "harbor"),
  write("harbor-exit-signs-bill", t.workday(-1), [
    ["Annual exit sign check", 200, 95_00, false],
    ["Batteries for exit signs", 1200, 21_00, true],
  ]),
];
