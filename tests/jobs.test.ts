/* What must stay true about money when a job is changed or cancelled. */
import assert from "node:assert/strict";
import { test } from "node:test";
import baseModule from "../src/core/base/module.ts";
import { type AnyModule, defineModule, defineSchema } from "../src/core/contract.ts";
import { id } from "../src/core/fields.ts";
import type { Attention } from "../src/core/links.ts";
import { allModules, refusal, type TestCompany, testCompany } from "./support.ts";

const work = defineSchema({
  id: "work",
  name: "Work",
  summary: "One hour per record, for these tests.",
  order: 1,
  uses: ["jobs"],
  permissions: { see: { label: "See work", roles: ["owner", "manager"] } },
  settings: {},
  tables: { hours: { jobId: id("Job") } },
});

const workModule: AnyModule = defineModule({
  schema: work,
  queries: {},
  actions: {
    log: work.action({
      permission: "see",
      input: { jobId: id("Job") },
      run(ctx, input) {
        const hour = ctx.tables.hours.add(input);
        ctx.history(`work/${hour.id}`, "Logged an hour");
        return { ref: `work/${hour.id}` };
      },
    }),
    bill: work.action({
      permission: "see",
      input: { ref: id("Work") },
      run: (ctx, { ref }) => ctx.claims.take(ref, "invoices/first"),
    }),
    unbill: work.action({
      permission: "see",
      input: {},
      run: (ctx) => ctx.claims.release("invoices/first"),
    }),
  },
  lists: {
    billable: (ctx, customerId) =>
      ctx.base
        .jobs({ customerId })
        .flatMap((job) => ctx.tables.hours.list({ jobId: job.id }))
        .map((hour) => ({
          ref: `work/${hour.id}`,
          jobId: hour.jobId,
          description: "Labor",
          quantity: 100,
          unitCents: 9_500,
          taxable: false,
          coveredByQuote: true,
        })),
  },
});

const jobOf = (customerId: string) => ({ title: "Fix it", customerId, billing: "actual" });

test("a job stays with its customer while its work is on an invoice", () => {
  const { as, customerId } = testCompany({ modules: [baseModule, workModule] });
  const other: { id: string } = as("manager", "base.addCustomer", { name: "Second Customer" });
  const { id: jobId }: { id: string } = as("manager", "base.addJob", jobOf(customerId));
  const edit = (values: object) =>
    as("manager", "base.editJob", { ...jobOf(customerId), id: jobId, ...values });
  const { ref }: { ref: string } = as("manager", "work.log", { jobId });
  edit({ customerId: other.id, version: 1 });
  edit({ version: 2 });

  as("manager", "work.bill", { ref });
  assert.throws(() => edit({ customerId: other.id, version: 3 }), refusal("conflict"));
  edit({ title: "Fix it twice", version: 3 });
  as("owner", "base.setModule", { id: "work", on: false });
  assert.throws(() => edit({ customerId: other.id, version: 4 }), refusal("conflict"));

  as("owner", "base.setModule", { id: "work", on: true });
  as("manager", "work.unbill");
  edit({ customerId: other.id, version: 4 });
});

test("a form that starts from a finished job can name it, and offers no other finished one", () => {
  const { as, customerId } = testCompany({ modules: allModules });
  const add = (title: string) => {
    const job: { id: string } = as("manager", "base.addJob", { ...jobOf(customerId), title });
    return job.id;
  };
  const [first, second, open] = [add("Fix the door"), add("Fix the lamp"), add("Fix the sink")];
  for (const id of [first, second]) as("manager", "base.setJobState", { id, state: "done" });
  const labels = (keep: string | null) => {
    const choices: { label: string }[] = as("field", "base.choices", { kind: "jobs", keep });
    return choices.map(({ label }) => label);
  };
  assert.deepEqual(labels(null), ["J-103 Fix the sink"]);
  assert.deepEqual(labels(first), ["J-103 Fix the sink", "J-101 Fix the door"]);
  assert.deepEqual(labels(open), ["J-103 Fix the sink"]);
  assert.deepEqual(labels("nothing"), ["J-103 Fix the sink"]);
});

/** A job from a won deal of $1,100.00 before tax. */
function wonJob({ as, customerId, owner }: TestCompany) {
  const deal = { title: "New lights", customerId, ownerId: owner.personId };
  const { id: dealId }: { id: string } = as("manager", "pipeline.addDeal", deal);
  const lines = [{ description: "Lights", quantity: 1100, unitCents: 10_000, taxable: true }];
  const quote = { id: dealId, version: 1, lines, discountPercent: 0, billing: "fixed" };
  as("manager", "pipeline.saveQuote", quote);
  as("manager", "pipeline.sendQuote", { id: dealId, version: 2 });
  const won: { jobId: string } = as("manager", "pipeline.winDeal", { id: dealId, version: 3 });
  return { dealId, jobId: won.jobId };
}

function readyCents({ as, customerId }: TestCompany): number | undefined {
  const customers: { id: string; cents: number }[] = as("manager", "invoices.ready");
  return customers.find(({ id: each }) => each === customerId)?.cents;
}

function toldAbout({ as }: TestCompany, jobId: string, role: "manager" | "field" = "manager") {
  const { attention }: { attention: Attention[] } = as(role, "base.today");
  return attention.filter(({ ref }) => ref === `jobs/${jobId}`);
}

test("the quote of a cancelled job is not ready to bill, and the office is told", () => {
  const company = testCompany({ modules: allModules });
  const { dealId, jobId } = wonJob(company);
  const setState = (state: string) =>
    company.as("manager", "base.setJobState", { id: jobId, state });
  assert.equal(readyCents(company), 110_000);
  assert.deepEqual(toldAbout(company, jobId), []);

  setState("cancelled");
  assert.equal(readyCents(company), 0);
  const [told, ...more] = toldAbout(company, jobId);
  assert.match(told?.detail ?? "", /\$1,100\.00/);
  assert.deepEqual(more, []);
  assert.deepEqual(toldAbout(company, jobId, "field"), []);
  const { customerId } = company;
  const bill = { customerId, jobId, work: [{ ref: `pipeline/${dealId}` }] };
  assert.throws(() => company.as("manager", "invoices.addInvoice", bill), refusal("conflict"));

  setState("open");
  assert.equal(readyCents(company), 110_000);
  assert.deepEqual(toldAbout(company, jobId), []);

  setState("cancelled");
  company.as("manager", "pipeline.reopenDeal", { id: dealId, reason: "They called it off" });
  assert.deepEqual(toldAbout(company, jobId), []);
});
