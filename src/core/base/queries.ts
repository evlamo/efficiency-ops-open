import type { Ctx, Customer, Job } from "../contract.ts";
import { choice, id, optional, whole } from "../fields.ts";
import { refuse } from "../refusal.ts";
import { currencyImpact } from "./currency.ts";
import { base } from "./schema.ts";

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** What a line of the History page is about. Settings and people are named in the line itself. */
function nameOf(ctx: Ctx<typeof base>, ref: string): string {
  if (/^(settings|people)\//.test(ref)) return "";
  return ctx.collect.titleOf(ref) ?? "Deleted record";
}

const wordsOf = (text: string): string[] => text.match(/[\p{L}\p{N}-]+/gu) ?? [];

/** "Added customer Cedar Cafe" already says "Cedar Cafe". */
function says(text: string, name: string): boolean {
  const words = new Set(wordsOf(text));
  return wordsOf(name).every((word) => words.has(word));
}

/** On the History page before anyone asks for more. */
export const LINES = 300;

export const COSTS_REF = "settings/costs";

/** The list is saved as a whole and has no row of its own, so its history counts the changes. */
export const costsVersion = (ctx: Ctx<typeof base>): number =>
  ctx.tables.history.list({ ref: COSTS_REF }).length + 1;

export const queries = {
  currencyImpact: base.query({ permission: "settings", input: {}, run: currencyImpact }),
  /** What the app needs before it can draw anything: who, where, and which modules. */
  start: base.query({
    permission: "see",
    input: {},
    run(ctx) {
      const { id: personId, name, role } = ctx.person;
      const waiting = ctx.collect.attention();
      return {
        person: { id: personId, name, role },
        company: ctx.company,
        today: ctx.today,
        modules: ctx.modules.map(({ id, name: moduleName, on }) => ({
          id,
          name: moduleName,
          on,
          waiting: waiting.find((part) => part.moduleId === id)?.value.length ?? 0,
        })),
      };
    },
  }),

  today: base.query({
    permission: "see",
    input: {},
    run: (ctx) => ({
      attention: ctx.collect
        .attention()
        .flatMap(({ moduleName, value }) => value.map((item) => ({ ...item, moduleName }))),
      figures: ctx.collect.figures().filter(({ value }) => value.length > 0),
    }),
  }),

  guide: base.query({
    permission: "see",
    input: {},
    run: (ctx) => ctx.collect.guide(),
  }),

  customers: base.query({
    permission: "customers",
    input: {},
    run: (ctx) => ctx.tables.customers.list().sort(byName),
  }),

  customer: base.query({
    permission: "customers",
    input: { id: id("Customer") },
    run: (ctx, input) => ({
      customer: ctx.tables.customers.get(input.id),
      jobs: ctx.tables.jobs.list({ customerId: input.id }).reverse(),
      related: ctx.collect.related({ customerId: input.id }),
    }),
  }),

  jobs: base.query({
    permission: "see",
    input: {},
    run(ctx) {
      const customers = new Map(ctx.tables.customers.list().map((row) => [row.id, row]));
      const describeJob = (job: Job) => ({
        ...job,
        customerName: customers.get(job.customerId)?.name ?? "",
      });
      return ctx.tables.jobs.list().reverse().map(describeJob);
    },
  }),

  job: base.query({
    permission: "see",
    input: { id: id("Job") },
    run(ctx, input) {
      const job = ctx.tables.jobs.get(input.id);
      const {
        id: customerId,
        name,
        contact,
        phone,
        address,
      }: Customer = ctx.tables.customers.get(job.customerId);
      return {
        job,
        customer: { id: customerId, name, contact, phone, address },
        source: job.sourceRef ? ctx.collect.describe(job.sourceRef) : null,
        related: ctx.collect.related({ jobId: job.id, customerId: job.customerId }),
      };
    },
  }),

  /** The same panels as on the job page, for screens that show what happened after a job was made. */
  jobPanels: base.query({
    permission: "see",
    input: { jobId: id("Job") },
    run(ctx, { jobId }) {
      const job = ctx.tables.jobs.get(jobId);
      return {
        job: ctx.collect.describe(`jobs/${jobId}`),
        related: ctx.collect.related({ jobId, customerId: job.customerId }),
      };
    },
  }),

  /** Names to pick from in forms. */
  choices: base.query({
    permission: "see",
    input: {
      kind: choice("Kind", { customers: "Customers", jobs: "Jobs", people: "People" }, "customers"),
      /** The job a form starts with. It is in the list even when it is finished. */
      keep: optional(id("Already chosen")),
    },
    run(ctx, { kind, keep }) {
      if (kind === "people") {
        const people = ctx.tables.people.list({ active: true }).sort(byName);
        return people.map((person) => ({ id: person.id, label: person.name }));
      }
      if (kind === "jobs") {
        const jobs = ctx.tables.jobs
          .list()
          .filter((job) => job.state === "open" || job.id === keep)
          .reverse();
        return jobs.map((job) => ({ id: job.id, label: `${job.number} ${job.title}` }));
      }
      if (!ctx.can("customers")) return refuse("forbidden", "Your role does not allow this.");
      return ctx.tables.customers
        .list()
        .sort(byName)
        .map((customer) => ({ id: customer.id, label: customer.name }));
    },
  }),

  /** History of one record this person may see, or of everything for whoever may change settings. */
  history: base.query({
    permission: "see",
    input: {
      ref: optional(id("Record")),
      /** How many lines of everything, from the newest. A record always gives all of its own. */
      count: optional(whole("How many", { min: 1 })),
    },
    run(ctx, { ref, count }) {
      if (ref === null) {
        if (!ctx.can("settings")) return refuse("forbidden", "Your role does not allow this.");
        const latest = ctx.tables.history
          .list()
          .reverse()
          .slice(0, count ?? LINES);
        const names = new Map(latest.map((line) => [line.ref, nameOf(ctx, line.ref)]));
        return latest.map((line) => {
          const name = names.get(line.ref) ?? "";
          return { ...line, about: says(line.text, name) ? "" : name };
        });
      }
      if (!ctx.collect.describe(ref)) {
        return refuse(
          "missing",
          "This is not here anymore. It was deleted, or the address is wrong.",
        );
      }
      return ctx.tables.history.list({ ref }).reverse();
    },
  }),

  people: base.query({
    permission: "settings",
    input: {},
    run: (ctx) => ctx.tables.people.list().sort(byName),
  }),

  moduleSettings: base.query({
    permission: "settings",
    input: {},
    run(ctx) {
      const saved = ctx.tables.modules.list();
      return Object.fromEntries(
        saved.map(({ id: moduleId, settings, version }) => [moduleId, { settings, version }]),
      );
    },
  }),

  costs: base.query({
    permission: "settings",
    input: {},
    run: (ctx) => ({
      rows: ctx.tables.costs.list().map(({ kind, yearlyCents }) => ({ kind, yearlyCents })),
      version: costsVersion(ctx),
    }),
  }),
};
