/* A week of hours on four jobs: some approved, some waiting, one sent back. */
import type { Sample } from "../../core/contract.ts";

interface SampleHours {
  id: string;
  by: string;
  jobId: string;
  /** Working day of the work itself, counted from today. */
  worked: number;
  /** When it was typed in. */
  logged: [offset: number, time: string];
  hours: number;
  note: string;
}

const ENTRIES: SampleHours[] = [
  {
    id: "hours-novak-1",
    by: "theo",
    jobId: "novak-breaker",
    worked: -5,
    logged: [-5, "16:00"],
    hours: 750,
    note: "Traced the circuit and pulled new cable",
  },
  {
    id: "hours-novak-2",
    by: "theo",
    jobId: "novak-breaker",
    worked: -4,
    logged: [-4, "12:20"],
    hours: 400,
    note: "Installed new breaker and outlets",
  },
  {
    id: "hours-mill-1",
    by: "priya",
    jobId: "mill-cooler-job",
    worked: -4,
    logged: [-4, "14:20"],
    hours: 500,
    note: "Ran conduit along the cold wall",
  },
  {
    id: "hours-mill-2",
    by: "theo",
    jobId: "mill-outage",
    worked: -3,
    logged: [-2, "07:20"],
    hours: 400,
    note: "Night call, new feed to the bottling hall",
  },
  {
    id: "hours-mill-dana",
    by: "dana",
    jobId: "mill-cooler-job",
    worked: -2,
    logged: [-2, "11:30"],
    hours: 150,
    note: "Walked through the plan with the brewery",
  },
  {
    id: "hours-cedar-1",
    by: "priya",
    jobId: "cedar-kitchen-job",
    worked: -1,
    logged: [-1, "10:20"],
    hours: 400,
    note: "First two kitchen circuits",
  },
  {
    id: "hours-mill-3",
    by: "theo",
    jobId: "mill-cooler-job",
    worked: -1,
    logged: [-1, "14:30"],
    hours: 900,
    note: "Connected the new panel",
  },
];

const APPROVED = ["hours-novak-1", "hours-novak-2", "hours-mill-1"];

export const sample: Sample = (t) => [
  {
    day: t.workday(-40),
    time: "09:00",
    by: "rosa",
    run: "base.saveModuleSettings",
    input: { id: "time", version: 1, values: { hourlyRateCents: 9500, taxHours: false } },
  },
  ...ENTRIES.map(({ id, by, worked, logged: [offset, time], ...details }) => ({
    day: t.workday(offset),
    time,
    by,
    run: "time.log",
    input: { ...details, day: t.workday(worked) },
    as: id,
  })),
  {
    day: t.workday(-2),
    time: "14:00",
    by: "dana",
    run: "time.approve",
    input: {
      entries: APPROVED.map((id) => ({ id, version: 1, charge: true })),
      rateCents: 9500,
    },
  },
  {
    day: t.workday(-1),
    time: "16:30",
    by: "dana",
    run: "time.sendBack",
    input: {
      id: "hours-mill-3",
      version: 1,
      reason: "The visit was five hours. Please check.",
    },
  },
];
