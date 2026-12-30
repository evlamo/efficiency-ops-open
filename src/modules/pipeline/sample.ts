/* Ten deals at different points, so every stage of the board has something in it. */
import type { Sample, SampleStep } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";

type SampleLine = [description: string, quantity: number, unitCents: number, taxable: boolean];

interface SampleDeal {
  id: string;
  title: string;
  customerId: string;
  ownerId?: string;
  notes?: string;
  added: Day;
}

interface SampleQuote {
  day: Day;
  lines: SampleLine[];
  discountPercent?: number;
  billing?: "fixed" | "actual";
}

const add = ({ id, added, ownerId = "dana", notes = "", ...deal }: SampleDeal): SampleStep => ({
  day: added,
  time: "09:40",
  by: ownerId,
  run: "pipeline.addDeal",
  input: { ...deal, ownerId, notes },
  as: id,
});

const quote = (id: string, { day, lines, ...rest }: SampleQuote): SampleStep => ({
  day,
  time: "11:05",
  by: "dana",
  run: "pipeline.saveQuote",
  input: {
    id,
    version: 1,
    discountPercent: 0,
    billing: "fixed",
    ...rest,
    lines: lines.map(([description, quantity, unitCents, taxable]) => ({
      description,
      quantity,
      unitCents,
      taxable,
    })),
  },
});

/** A deal starts at version 1, the quote makes it 2 and sending makes it 3. */
const send = (id: string, day: Day): SampleStep => ({
  day,
  time: "14:20",
  by: "dana",
  run: "pipeline.sendQuote",
  input: { id, version: 2 },
});

const win = (id: string, day: Day, jobId: string): SampleStep => ({
  day,
  time: "10:30",
  by: "dana",
  run: "pipeline.winDeal",
  input: { id, version: 3 },
  as: jobId,
});

export const sample: Sample = (t) => [
  add({
    id: "garcia-charger",
    title: "EV charger in the garage",
    customerId: "garcia",
    ownerId: "omar",
    added: t.workday(-40),
  }),
  quote("garcia-charger", {
    day: t.workday(-39),
    lines: [
      ["Wall charger, 48 amp", 100, 64900, true],
      ["New 60 amp circuit from the main panel", 100, 38500, true],
      ["Installation and testing", 600, 9500, false],
    ],
  }),
  send("garcia-charger", t.workday(-39)),
  win("garcia-charger", t.workday(-36), "garcia-charger-job"),

  add({
    id: "cedar-kitchen",
    title: "New circuits for the kitchen",
    customerId: "cedar",
    notes: "Work has to be done before 10 AM or after closing.",
    added: t.workday(-28),
  }),
  quote("cedar-kitchen", {
    day: t.workday(-27),
    lines: [
      ["Dedicated 20 amp circuits", 400, 21500, true],
      ["Commercial outlets with covers", 600, 4850, true],
      ["Labor, two electricians", 1400, 9500, false],
    ],
    discountPercent: 500,
  }),
  send("cedar-kitchen", t.workday(-26)),
  win("cedar-kitchen", t.workday(-22), "cedar-kitchen-job"),

  add({
    id: "novak-fan",
    title: "Attic fan",
    customerId: "novak",
    ownerId: "omar",
    added: t.workday(-25),
  }),
  quote("novak-fan", {
    day: t.workday(-24),
    lines: [
      ["Attic fan with thermostat", 100, 28900, true],
      ["Installation", 350, 9500, false],
    ],
  }),
  send("novak-fan", t.workday(-24)),
  {
    day: t.workday(-17),
    time: "15:10",
    by: "omar",
    run: "pipeline.loseDeal",
    input: { id: "novak-fan", version: 3, reason: "They decided to wait until next year" },
  },

  add({
    id: "brightside-cooling",
    title: "Air conditioning for the nap room",
    customerId: "brightside",
    added: t.workday(-22),
  }),
  quote("brightside-cooling", {
    day: t.workday(-21),
    lines: [
      ["Ductless unit, 12,000 BTU", 100, 178000, true],
      ["Mounting, wiring and startup", 900, 9500, false],
    ],
  }),
  send("brightside-cooling", t.workday(-20)),

  add({
    id: "mill-cooler",
    title: "Rewire the walk-in cooler",
    customerId: "mill",
    ownerId: "omar",
    notes: "Hard to price before the panels are off, so they pay time and materials.",
    added: t.workday(-12),
  }),
  quote("mill-cooler", {
    day: t.workday(-11),
    lines: [
      ["Estimate: labor", 1600, 9500, false],
      ["Estimate: cable, conduit and fittings", 100, 42000, true],
    ],
    billing: "actual",
  }),
  send("mill-cooler", t.workday(-11)),
  win("mill-cooler", t.workday(-8), "mill-cooler-job"),

  add({
    id: "cafe-cellar",
    title: "New panel in the basement",
    customerId: "cedar",
    added: t.workday(-10),
  }),
  quote("cafe-cellar", {
    day: t.workday(-9),
    lines: [
      ["200 amp panel with breakers", 100, 164000, true],
      ["Labor, one electrician", 1900, 9500, false],
    ],
  }),
  send("cafe-cellar", t.workday(-9)),
  win("cafe-cellar", t.workday(-7), "cafe-panel"),

  add({
    id: "library-panel",
    title: "Replace the main electrical panel",
    customerId: "library",
    added: t.workday(-7),
  }),
  quote("library-panel", {
    day: t.workday(-6),
    lines: [
      ["400 amp panel with breakers", 100, 386000, true],
      ["Removal of the old panel", 100, 45000, false],
      ["Labor, two electricians over two evenings", 2400, 9500, false],
      ["City inspection fee", 100, 18500, false],
    ],
  }),
  send("library-panel", t.workday(-5)),

  add({
    id: "harbor-hallways",
    title: "LED lighting for six hallways",
    customerId: "harbor",
    notes: "They have two more buildings that need the same work.",
    added: t.workday(-6),
  }),
  quote("harbor-hallways", {
    day: t.workday(-2),
    lines: [
      ["LED ceiling fixtures", 4800, 8900, true],
      ["Motion sensors", 1200, 5400, true],
      ["Labor, two electricians", 3200, 9500, false],
    ],
    discountPercent: 1500,
  }),
  {
    day: t.workday(-1),
    time: "09:15",
    by: "dana",
    run: "pipeline.askForDiscount",
    input: {
      id: "harbor-hallways",
      version: 2,
      reason: "They will give us the other two buildings if we take 15% off",
    },
  },

  add({
    id: "willow-lighting",
    title: "New lighting in three treatment rooms",
    customerId: "willow",
    ownerId: "rosa",
    notes: "Closed on Fridays, so that is the best day for the work.",
    added: t.workday(-4),
  }),
  quote("willow-lighting", {
    day: t.workday(-1),
    lines: [
      ["Dimmable LED panels", 900, 14500, true],
      ["Dimmer switches", 300, 6200, true],
      ["Labor, one electrician", 900, 9500, false],
    ],
  }),

  add({
    id: "library-doors",
    title: "Power for automatic doors",
    customerId: "library",
    ownerId: "omar",
    added: t.workday(-1),
  }),
];
