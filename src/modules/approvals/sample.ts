/* Two requests made directly. The discount request comes from Pipeline's own steps. */
import type { Sample } from "../../core/contract.ts";

export const sample: Sample = (t) => [
  {
    day: t.workday(-15),
    time: "08:20",
    by: "priya",
    run: "approvals.ask",
    input: {
      title: "First aid class for the crew",
      amountCents: 360_00,
      reason: "Three certifications expire next month.",
    },
    as: "first-aid",
  },
  {
    day: t.workday(-14),
    time: "13:45",
    by: "dana",
    run: "approvals.decide",
    input: {
      id: "first-aid",
      version: 1,
      approve: true,
      answer: "Good idea. Book the Friday class.",
    },
  },
  {
    day: t.workday(-2),
    time: "16:05",
    by: "theo",
    run: "approvals.ask",
    input: {
      title: "New cable tester",
      amountCents: 189_00,
      reason: "The old one gives wrong readings, so I check everything twice.",
    },
    as: "cable-tester",
  },
];
