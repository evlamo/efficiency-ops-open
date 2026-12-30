/* Twelve visits around today: finished, booked, one overnight and one cancelled. */
import type { Sample, SampleStep } from "../../core/contract.ts";
import type { Day } from "../../core/days.ts";

interface SampleVisit {
  id: string;
  jobId: string;
  personId: string;
  day: Day;
  from: string;
  until: string;
  booked: [day: Day, time: string];
  by?: string;
  note?: string;
}

const book = (visit: SampleVisit): SampleStep => ({
  day: visit.booked[0],
  time: visit.booked[1],
  by: visit.by ?? "dana",
  run: "scheduling.book",
  input: {
    jobId: visit.jobId,
    personId: visit.personId,
    day: visit.day,
    start: visit.from,
    end: visit.until,
    note: visit.note ?? "",
  },
  as: visit.id,
});

/** Every visit here is finished as it was booked, so at version 1. */
const finish = (id: string, by: string, day: Day, time: string): SampleStep => ({
  day,
  time,
  by,
  run: "scheduling.finish",
  input: { id, version: 1 },
});

export const sample: Sample = (t) => [
  book({
    id: "visit-garcia-1",
    jobId: "garcia-charger-job",
    personId: "marcus",
    day: t.workday(-30),
    from: "09:00",
    until: "16:00",
    booked: [t.workday(-35), "09:00"],
  }),
  finish("visit-garcia-1", "marcus", t.workday(-30), "16:10"),

  book({
    id: "visit-novak-1",
    jobId: "novak-breaker",
    personId: "theo",
    day: t.workday(-5),
    from: "08:00",
    until: "15:30",
    booked: [t.workday(-7), "09:00"],
  }),
  finish("visit-novak-1", "theo", t.workday(-5), "15:40"),

  book({
    id: "visit-novak-2",
    jobId: "novak-breaker",
    personId: "theo",
    day: t.workday(-4),
    from: "08:00",
    until: "12:00",
    booked: [t.workday(-7), "09:05"],
  }),
  finish("visit-novak-2", "theo", t.workday(-4), "12:10"),

  book({
    id: "visit-mill-1",
    jobId: "mill-cooler-job",
    personId: "priya",
    day: t.workday(-4),
    from: "09:00",
    until: "14:00",
    booked: [t.workday(-7), "09:10"],
  }),
  finish("visit-mill-1", "priya", t.workday(-4), "14:10"),

  book({
    id: "visit-mill-night",
    jobId: "mill-outage",
    personId: "theo",
    day: t.workday(-3),
    from: "22:00",
    until: "02:00",
    booked: [t.workday(-3), "16:45"],
    by: "omar",
    note: "Ring the bell at the loading dock, the front is locked at night.",
  }),
  finish("visit-mill-night", "theo", t.workday(-2), "07:10"),

  book({
    id: "visit-mill-2",
    jobId: "mill-cooler-job",
    personId: "theo",
    day: t.workday(-1),
    from: "09:00",
    until: "14:00",
    booked: [t.workday(-6), "16:50"],
  }),
  finish("visit-mill-2", "theo", t.workday(-1), "14:10"),

  book({
    id: "visit-cedar-1",
    jobId: "cedar-kitchen-job",
    personId: "priya",
    day: t.workday(-1),
    from: "06:00",
    until: "10:00",
    booked: [t.workday(-6), "10:10"],
  }),
  finish("visit-cedar-1", "priya", t.workday(-1), "10:10"),

  book({
    id: "visit-novak-3",
    jobId: "novak-breaker",
    personId: "theo",
    day: t.workday(0),
    from: "08:00",
    until: "11:00",
    booked: [t.workday(-2), "09:00"],
  }),
  book({
    id: "visit-mill-3",
    jobId: "mill-cooler-job",
    personId: "theo",
    day: t.workday(0),
    from: "11:00",
    until: "15:00",
    booked: [t.workday(-2), "09:05"],
  }),
  book({
    id: "visit-cedar-2",
    jobId: "cedar-kitchen-job",
    personId: "priya",
    day: t.workday(0),
    from: "15:00",
    until: "19:00",
    booked: [t.workday(-2), "09:10"],
  }),
  book({
    id: "visit-harbor-1",
    jobId: "harbor-lights",
    personId: "lena",
    day: t.workday(1),
    from: "09:00",
    until: "13:00",
    booked: [t.workday(-2), "09:15"],
  }),

  book({
    id: "visit-mill-4",
    jobId: "mill-cooler-job",
    personId: "cal",
    day: t.workday(2),
    from: "09:00",
    until: "12:00",
    booked: [t.workday(-2), "09:20"],
  }),
  {
    day: t.workday(-1),
    time: "11:00",
    by: "dana",
    run: "scheduling.cancel",
    input: { id: "visit-mill-4", version: 1, reason: "The brewery asked for next week" },
  },
];
