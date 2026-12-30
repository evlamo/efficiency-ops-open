/* Five costs: two to pay back and bill, one already paid back, two waiting for a yes. */
import type { Sample, SampleStep } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";

interface SampleCost {
  id: string;
  by: string;
  day: Day;
  time: string;
  title: string;
  paidTo: string;
  amountCents: number;
  paidWith?: "own" | "company";
  /** Every sample cost on a job is charged to its customer. */
  jobId?: string;
}

const handIn = ({ id, by, time, paidWith = "own", ...cost }: SampleCost): SampleStep => ({
  day: cost.day,
  time,
  by,
  run: "expenses.add",
  input: { ...cost, paidWith, charge: cost.jobId !== undefined },
  as: id,
});

export const sample: Sample = (t) => [
  handIn({
    id: "cost-parking",
    by: "theo",
    day: t.workday(-5),
    time: "16:05",
    title: "Parking near the site",
    paidTo: "City garage",
    amountCents: 14_00,
    jobId: "novak-breaker",
  }),
  handIn({
    id: "cost-lift",
    by: "priya",
    day: t.workday(-4),
    time: "15:10",
    title: "Platform lift for one day",
    paidTo: "Tool rental shop",
    amountCents: 95_00,
    jobId: "mill-cooler-job",
  }),
  handIn({
    id: "cost-fuel",
    by: "marcus",
    day: t.workday(-3),
    time: "17:00",
    title: "Fuel for van 2",
    paidTo: "Gas station",
    amountCents: 62_40,
  }),
  {
    day: t.workday(-2),
    time: "15:00",
    by: "dana",
    run: "expenses.payBack",
    input: { costs: [{ id: "cost-fuel", version: 1 }] },
  },
  handIn({
    id: "cost-drill",
    by: "cal",
    day: t.workday(-2),
    time: "16:20",
    title: "Core drill rental",
    paidTo: "Tool rental shop",
    amountCents: 240_00,
    paidWith: "company",
    jobId: "mill-cooler-job",
  }),
  handIn({
    id: "cost-printer",
    by: "dana",
    day: t.workday(-1),
    time: "13:00",
    title: "Printer for the office",
    paidTo: "Office store",
    amountCents: 320_00,
    paidWith: "company",
  }),
];
