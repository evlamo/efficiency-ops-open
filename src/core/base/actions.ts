import { changesIn, editLine } from "../changes.ts";
import type { Ctx, Job, Person } from "../contract.ts";
import { isTimeZone } from "../days.ts";
import { check, choice, data, flag, id, list, optionalText, text, version } from "../fields.ts";
import { Refusal, refuse } from "../refusal.ts";
import { ROLE_NAMES } from "../roles.ts";
import { currencyImpact } from "./currency.ts";
import { COSTS_REF, costsVersion } from "./queries.ts";
import { base } from "./schema.ts";
import {
  companyInput,
  costRow,
  customerInput,
  JOB_STATES,
  jobInput,
  personInput,
} from "./tables.ts";

type BaseCtx = Ctx<typeof base>;

function assertTimeZone(timeZone: string): void {
  if (isTimeZone(timeZone)) return;
  refuse("invalid", "Some fields need another look.", {
    timeZone: "Use a name like America/Chicago.",
  });
}

/** A company without an owner could never change its settings again. */
function assertOwnerRemains(ctx: BaseCtx, person: Person, next: Partial<Person>): void {
  const stays = (next.role ?? person.role) === "owner" && (next.active ?? person.active);
  const others = ctx.tables.people
    .list({ role: "owner", active: true })
    .filter((other) => other.id !== person.id);
  if (!stays && others.length === 0) {
    refuse("conflict", "The company needs an owner. Make someone else an owner first.");
  }
}

function assertEmailFree(ctx: BaseCtx, email: string, exceptId?: string): void {
  const taken = ctx.tables.people
    .list()
    .some((person) => person.id !== exceptId && person.email.toLowerCase() === email.toLowerCase());
  if (taken) {
    refuse("invalid", "Some fields need another look.", {
      email: "Someone already uses this email.",
    });
  }
}

/** Otherwise the first customer would pay for a job that belongs to the second. */
function assertNotBilled(ctx: BaseCtx, job: Job): void {
  const holder = ctx.collect.workOf(job).find((line) => line.holder)?.holder;
  if (!holder) return;
  const invoice = ctx.collect.describe(holder)?.title ?? "an invoice";
  refuse(
    "conflict",
    `Work from this job is on ${invoice}, so its customer cannot change. Take the work off that invoice first.`,
  );
}

export const actions = {
  saveCompany: base.action({
    permission: "settings",
    input: {
      ...companyInput,
      version: version(),
      currencyReview: optionalText("Currency change reviewed"),
    },
    run(ctx, { version: seen, currencyReview, ...values }) {
      assertTimeZone(values.timeZone);
      const from = ctx.company.currency;
      const to = values.currency;
      let history = "Changed the company details";
      if (from !== to) {
        ctx.tables.company.get("company", seen);
        const { review } = currencyImpact(ctx);
        if (review && currencyReview !== `${review}:${to}`) {
          throw new Refusal(
            "conflict",
            "Check which amounts will change currency. Nothing was saved.",
            {},
            { isStale: true },
          );
        }
        history += `. Changed currency from ${from} to ${to}. Amounts were not converted`;
      }
      ctx.tables.company.change("company", values, seen);
      ctx.history("settings/company", history);
    },
  }),

  setModule: base.action({
    permission: "settings",
    input: { id: text("Module"), on: flag("On") },
    run(ctx, { id: moduleId, on }) {
      const module = ctx.modules.find((candidate) => candidate.id === moduleId);
      if (!module) return refuse("missing", "There is no such module.");
      if (module.on === on) return;
      ctx.tables.modules.change(moduleId, { on });
      ctx.history("settings/modules", `Turned ${module.name} ${on ? "on" : "off"}`);
      if (on) ctx.emit("module.on", { id: moduleId });
    },
  }),

  saveModuleSettings: base.action({
    permission: "settings",
    input: { id: text("Module"), version: version(), values: data<unknown>("Values", {}) },
    run(ctx, { id: moduleId, version: seen, values }) {
      const module = ctx.modules.find((candidate) => candidate.id === moduleId);
      if (!module) return refuse("missing", "There is no such module.");
      // One page and one history for all modules, so the last line may be about another one.
      if (ctx.tables.modules.get(moduleId).version !== seen) {
        const last = ctx.tables.history.list({ ref: "settings/modules" }).at(-1);
        const other =
          last?.personId !== ctx.person.id && last?.text === `Changed the ${module.name} settings`;
        ctx.outOfDate(
          "settings/modules",
          other
            ? `Someone else saved the ${module.name} settings.`
            : `Check the ${module.name} settings.`,
        );
      }
      const settings = check(module.settings, values);
      ctx.tables.modules.change(moduleId, { settings });
      ctx.history("settings/modules", `Changed the ${module.name} settings`);
    },
  }),

  addPerson: base.action({
    permission: "settings",
    input: personInput,
    run(ctx, input) {
      assertEmailFree(ctx, input.email);
      const person = ctx.tables.people.add({ ...input, active: true });
      ctx.history(`people/${person.id}`, `Added ${person.name} as ${ROLE_NAMES[person.role]}`);
      return { id: person.id };
    },
  }),

  editPerson: base.action({
    permission: "settings",
    input: { ...personInput, id: id("Person"), version: version(), active: flag("Active", true) },
    run(ctx, { id: personId, version: seen, ...values }) {
      const before = ctx.tables.people.get(personId);
      assertOwnerRemains(ctx, before, values);
      assertEmailFree(ctx, values.email, personId);
      const person = ctx.tables.people.change(personId, values, seen);
      const access = person.active ? ROLE_NAMES[person.role] : "no access";
      ctx.history(`people/${personId}`, `Changed ${person.name}: ${access}`);
    },
  }),

  /** Only the history line. The server makes the link itself, see src/server/account.ts. */
  noteSignInLink: base.action({
    permission: "settings",
    input: { id: id("Person") },
    run(ctx, { id: personId }) {
      const person = ctx.tables.people.get(personId);
      if (!person.active) refuse("conflict", "Give this person access first.");
      ctx.history(`people/${personId}`, `Made a sign-in link for ${person.name}`);
    },
  }),

  addCustomer: base.action({
    permission: "customers",
    input: customerInput,
    run(ctx, input) {
      const customer = ctx.tables.customers.add(input);
      ctx.history(`customers/${customer.id}`, `Added customer ${customer.name}`);
      return { id: customer.id };
    },
  }),

  editCustomer: base.action({
    permission: "customers",
    input: { ...customerInput, id: id("Customer"), version: version() },
    run(ctx, { id: customerId, version: seen, ...values }) {
      const before = ctx.tables.customers.get(customerId);
      const customer = ctx.tables.customers.change(customerId, values, seen);
      const changes = changesIn(customerInput, before, customer);
      ctx.history(`customers/${customerId}`, editLine(customer.name, changes));
    },
  }),

  addJob: base.action({
    permission: "jobs",
    input: jobInput,
    run(ctx, input) {
      const job = ctx.base.addJob({ ...input, sourceRef: null });
      return { id: job.id };
    },
  }),

  editJob: base.action({
    permission: "jobs",
    input: { ...jobInput, id: id("Job"), version: version() },
    run(ctx, { id: jobId, version: seen, ...values }) {
      const before = ctx.tables.jobs.get(jobId);
      if (before.sourceRef && before.customerId !== values.customerId) {
        refuse("conflict", "This job came from a deal, so its customer cannot change.");
      }
      // The quote and the hours could both be billed if this changed halfway.
      if (before.sourceRef && before.billing !== values.billing) {
        refuse("conflict", "This job came from a deal, so how it is billed cannot change.");
      }
      if (before.customerId !== values.customerId) assertNotBilled(ctx, before);
      const customer = ctx.tables.customers.get(values.customerId);
      const job = ctx.tables.jobs.change(jobId, values, seen);
      const nameOf = (customerId: string) => ctx.tables.customers.get(customerId).name;
      const words = { title: { label: "Title" }, customerId: { show: nameOf } };
      const line = editLine(job.number, changesIn(jobInput, before, job, words));
      ctx.history(`jobs/${jobId}`, line);
      const changes = [
        before.customerId !== job.customerId && `now for ${customer.name}`,
        before.billing !== job.billing && "now billed another way",
      ].filter(Boolean);
      if (changes.length === 0) return;
      ctx.emit("job.changed", { id: jobId, what: `${job.number} is ${changes.join(" and ")}` });
    },
  }),

  setJobState: base.action({
    permission: "jobs",
    input: { id: id("Job"), version: version(), state: choice("State", JOB_STATES, "open") },
    run(ctx, { id: jobId, version: seen, state }) {
      const { number } = ctx.tables.jobs.get(jobId, seen);
      ctx.base.changeJobState(
        jobId,
        state,
        `Marked ${number} as ${JOB_STATES[state].toLowerCase()}`,
      );
    },
  }),

  saveCosts: base.action({
    permission: "settings",
    input: { rows: list("Tools", costRow), version: version() },
    run(ctx, { rows, version: seen }) {
      if (seen !== costsVersion(ctx)) ctx.outOfDate(COSTS_REF);
      for (const { id: oldId } of ctx.tables.costs.list()) ctx.tables.costs.remove(oldId);
      for (const row of rows) ctx.tables.costs.add(row);
      ctx.history(COSTS_REF, "Changed the cost of current tools");
    },
  }),
};
