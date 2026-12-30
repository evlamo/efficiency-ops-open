/* Five parts, four jobs that used some, and one order that waits for a yes. */
import type { Sample } from "../../core/contract.ts";

const parts = [
  {
    id: "part-breaker",
    name: "20 amp breaker",
    unit: "each",
    onHand: 14_00,
    warnAt: 5_00,
    orderSize: 20_00,
    costCents: 9_80,
    priceCents: 18_50,
  },
  {
    id: "part-cable",
    name: "12-2 cable",
    unit: "ft",
    onHand: 650_00,
    warnAt: 200_00,
    orderSize: 500_00,
    costCents: 62,
    priceCents: 1_15,
  },
  {
    id: "part-outlet",
    name: "Outlet with cover",
    unit: "each",
    onHand: 44_00,
    warnAt: 10_00,
    orderSize: 40_00,
    costCents: 3_10,
    priceCents: 7_50,
  },
  {
    id: "part-conduit",
    name: "Half inch conduit, 10 foot piece",
    unit: "each",
    onHand: 22_00,
    warnAt: 12_00,
    orderSize: 30_00,
    costCents: 5_40,
    priceCents: 11_00,
  },
  {
    id: "part-filter",
    name: "Air filter 16 x 25",
    unit: "each",
    onHand: 5_00,
    warnAt: 8_00,
    orderSize: 24_00,
    costCents: 6_25,
    priceCents: 14_00,
  },
] as const;

interface SampleUse {
  jobId: string;
  by: string;
  daysAgo: number;
  time: string;
  parts: Partial<Record<(typeof parts)[number]["id"], number>>;
}

const uses: SampleUse[] = [
  {
    jobId: "novak-breaker",
    by: "theo",
    daysAgo: 4,
    time: "12:15",
    parts: { "part-breaker": 1_00, "part-cable": 40_00, "part-outlet": 2_00 },
  },
  {
    jobId: "mill-cooler-job",
    by: "priya",
    daysAgo: 4,
    time: "14:15",
    parts: { "part-conduit": 14_00, "part-cable": 120_00 },
  },
  {
    jobId: "mill-outage",
    by: "theo",
    daysAgo: 2,
    time: "07:15",
    parts: { "part-breaker": 3_00 },
  },
  {
    jobId: "cedar-kitchen-job",
    by: "priya",
    daysAgo: 1,
    time: "10:15",
    parts: { "part-breaker": 4_00, "part-cable": 90_00, "part-outlet": 6_00 },
  },
];

export const sample: Sample = (t) => [
  ...parts.map(({ id, ...input }, index) => ({
    day: t.workday(-45),
    time: `09:${String(index * 5).padStart(2, "0")}`,
    by: "dana",
    run: "inventory.addPart",
    input,
    as: id,
  })),
  ...uses.map(({ jobId, by, daysAgo, time, parts: used }) => ({
    day: t.workday(-daysAgo),
    time,
    by,
    run: "inventory.use",
    input: {
      jobId,
      parts: Object.entries(used).map(([partId, quantity]) => ({ partId, quantity })),
    },
  })),
  {
    day: t.workday(-2),
    time: "15:30",
    by: "omar",
    run: "inventory.order",
    input: { partId: "part-filter", quantity: 24_00, unitCents: 6_25 },
    as: "order-filter",
  },
];
