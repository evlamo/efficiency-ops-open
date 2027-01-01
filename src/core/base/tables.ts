import { DEFAULT_ACCENT } from "../default-accent.ts";
import {
  choice,
  color,
  data,
  email,
  flag,
  id,
  longText,
  money,
  optional,
  optionalText,
  percent,
  picture,
  ref,
  text,
} from "../fields.ts";
import { ROLE_NAMES } from "../roles.ts";

export const CURRENCIES = {
  USD: "US dollar",
  CAD: "Canadian dollar",
  AUD: "Australian dollar",
  NZD: "New Zealand dollar",
  GBP: "British pound",
  EUR: "Euro",
} as const;

export type Currency = keyof typeof CURRENCIES;

export const JOB_STATES = { open: "Open", done: "Done", cancelled: "Canceled" } as const;

export const BILLING = {
  fixed: "Fixed price",
  actual: "Time and materials",
} as const;

export const companyInput = {
  name: text("Company name", { max: 80 }),
  phone: optionalText("Phone", { max: 40 }),
  email: optionalText("Email for customers", { max: 120 }),
  address: longText("Address", { max: 300 }),
  logo: picture("Logo", "Without one, the company name is shown as text."),
  logoDark: picture("Logo for dark screens", "A light version of the logo."),
  color: color(
    "Accent color",
    DEFAULT_ACCENT,
    "For buttons and links. Adjusted if it would be hard to read.",
  ),
  tabTitle: optionalText("Browser tab title", {
    max: 60,
    hint: "Leave blank to use the company name.",
  }),
  icon: picture("Browser tab icon", "A small square picture."),
  timeZone: text("Time zone", {
    initial: "America/New_York",
    hint: "For example, America/Chicago.",
  }),
  currency: choice("Currency", CURRENCIES, "USD"),
  taxName: text("Tax name", { initial: "Sales tax", max: 30 }),
  taxPercent: percent("Tax rate", { max: 5000, hint: "Used on new quotes and invoices." }),
};

export const customerInput = {
  name: text("Name", { max: 120 }),
  contact: optionalText("Contact person", { max: 120 }),
  email: optionalText("Email", { max: 120 }),
  phone: optionalText("Phone", { max: 40 }),
  address: longText("Address", { max: 300 }),
  notes: longText("Notes", { hint: "Only the office sees these." }),
};

export const jobInput = {
  title: text("What is the job?", { max: 160 }),
  customerId: ref("Customer", "customers"),
  billing: choice("Billing", BILLING, "actual"),
  notes: longText("Notes for the crew"),
};

export const personInput = {
  name: text("Name", { max: 80 }),
  email: email("Email", { max: 120, hint: "They sign in with this." }),
  role: choice("Role", ROLE_NAMES, "field"),
};

export const costRow = {
  kind: text("Type of tool"),
  yearlyCents: money("What you pay per year"),
};

/** The shared records. Kept apart from the schema because the module contract refers to them. */
export const baseTables = {
  company: companyInput,
  people: { ...personInput, active: flag("Active", true) },
  customers: customerInput,
  jobs: {
    ...jobInput,
    number: text("Number"),
    state: choice("State", JOB_STATES, "open"),
    sourceRef: optional(id("Made from")),
  },
  modules: { on: flag("On"), settings: data<Record<string, unknown>>("Settings", {}) },
  history: {
    ref: id("Record"),
    text: text("What happened", { max: 50_000 }),
    personId: id("Person"),
    personName: text("Name"),
  },
  claims: { holder: id("Held by") },
  counters: { next: data<number>("Next", 1) },
  receipts: {
    operation: id("Action"),
    result: data<unknown>("Result", null),
    /** Tells whether the same content was sent again. */
    sent: text("Sent"),
    /** The history line it wrote, to say what was saved. */
    did: data<{ ref: string; text: string } | null>("Did", null),
  },
  costs: costRow,
};
