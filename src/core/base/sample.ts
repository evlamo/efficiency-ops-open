/* Marlpit Electric & Air: a made-up company, its people, customers and first jobs. */
import type { Sample } from "../contract.ts";

export const sampleCompany = {
  ownerId: "rosa",
  owner: { name: "Rosa Marl", email: "rosa@example.com" },
  company: {
    name: "Marlpit Electric & Air",
    phone: "555-0100",
    email: "office@example.com",
    address: "18 Foundry Lane\nMarlpit, OH 00000",
    taxName: "Sales tax",
    taxPercent: 675,
    currency: "USD",
  },
} as const;

/** The people a visitor can switch to in the demo. */
export const DEMO_PEOPLE = ["rosa", "dana", "theo"] as const;

const people = [
  ["dana", "Dana Whitlock", "manager"],
  ["omar", "Omar Reyes", "manager"],
  ["theo", "Theo Banner", "field"],
  ["priya", "Priya Nair", "field"],
  ["marcus", "Marcus Bell", "field"],
  ["lena", "Lena Hofmann", "field"],
  ["cal", "Cal Whitaker", "field"],
  ["june", "June Park", "field"],
  ["andre", "Andre Silva", "field"],
  ["nora", "Nora Quinn", "field"],
  ["wes", "Wes Tillman", "field"],
] as const;

const customers = [
  [
    "willow",
    "Willow Street Dental",
    "Dr. Amara Osei",
    "555-0111",
    "210 Willow Street\nMarlpit, OH 00000",
  ],
  ["cedar", "Cedar & Pine Cafe", "Jonah Pike", "555-0112", "7 Market Square\nMarlpit, OH 00000"],
  [
    "harbor",
    "Harbor View Apartments",
    "Simone Ortega",
    "555-0113",
    "500 Quay Road\nMarlpit, OH 00000",
  ],
  [
    "brightside",
    "Brightside Daycare",
    "Kelly Tran",
    "555-0114",
    "33 Orchard Avenue\nMarlpit, OH 00000",
  ],
  ["mill", "Old Mill Brewing", "Pete Lindgren", "555-0115", "1 Mill Race\nMarlpit, OH 00000"],
  ["garcia", "Elena Garcia", "", "555-0116", "82 Larch Court\nMarlpit, OH 00000"],
  ["novak", "Tom and Ivy Novak", "", "555-0117", "14 Fern Hill\nMarlpit, OH 00000"],
  [
    "library",
    "Marlpit Public Library",
    "Grace Adeyemi",
    "555-0118",
    "2 Civic Way\nMarlpit, OH 00000",
  ],
] as const;

/** Jobs that did not start as a deal. */
const jobs = [
  {
    id: "novak-breaker",
    title: "Find and fix tripping breaker",
    customerId: "novak",
    notes: "Kitchen circuit trips when the oven and microwave run at the same time.",
    daysAgo: 9,
    time: "11:20",
    by: "omar",
  },
  {
    id: "harbor-lights",
    title: "Repair lights on two floors",
    customerId: "harbor",
    notes: "The building manager will unlock the electrical room. Ask for Simone.",
    daysAgo: 7,
    time: "09:30",
    by: "dana",
  },
  {
    id: "mill-outage",
    title: "Power out in the bottling hall",
    customerId: "mill",
    notes: "The bottling line shuts down at 10 PM. Work after that.",
    daysAgo: 3,
    time: "16:30",
    by: "omar",
  },
  {
    id: "garcia-heatpump",
    title: "Install heat pump upstairs",
    customerId: "garcia",
    notes: "The unit is already in the garage.",
    daysAgo: 2,
    time: "10:40",
    by: "omar",
  },
] as const;

export const sample: Sample = (t) => [
  ...people.map(([id, name, role], index) => ({
    day: t.workday(-55),
    time: `09:${10 + index}`,
    by: "rosa",
    run: "base.addPerson",
    input: { name, role, email: `${id}@example.com` },
    as: id,
  })),
  ...customers.map(([id, name, contact, phone, address], index) => ({
    day: t.workday(-50 + index),
    time: "10:15",
    by: "dana",
    run: "base.addCustomer",
    input: { name, contact, phone, address, email: `${id}@example.com` },
    as: id,
  })),
  ...jobs.map(({ id, daysAgo, time, by, ...input }) => ({
    day: t.workday(-daysAgo),
    time,
    by,
    run: "base.addJob",
    input: { ...input, billing: "actual" },
    as: id,
  })),
];
