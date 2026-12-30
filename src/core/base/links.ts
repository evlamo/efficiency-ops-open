/* Customers, jobs and people, as every module uses them through ctx.base. */
import type { Ctx, Customer, Job, Person } from "../contract.ts";
import type { base } from "./schema.ts";

type BaseCtx = Ctx<typeof base>;

export interface NewJob {
  title: string;
  customerId: string;
  billing: Job["billing"];
  notes: string;
  /** The record this job came from, such as "pipeline/abc". */
  sourceRef: string | null;
}

export const offers = {
  customer: (ctx: BaseCtx, id: string): Customer => ctx.tables.customers.get(id),
  customers: (ctx: BaseCtx): Customer[] => ctx.tables.customers.list(),
  job: (ctx: BaseCtx, id: string): Job => ctx.tables.jobs.get(id),
  jobs: (ctx: BaseCtx, where: Partial<Job> = {}): Job[] => ctx.tables.jobs.list(where),
  person: (ctx: BaseCtx, id: string): Person => ctx.tables.people.get(id),
  people: (ctx: BaseCtx): Person[] => ctx.tables.people.list(),

  addJob(ctx: BaseCtx, job: NewJob): Job {
    ctx.tables.customers.get(job.customerId);
    const number = `J-${ctx.nextNumber("jobs", 101)}`;
    const added = ctx.tables.jobs.add({ ...job, number, state: "open" });
    ctx.history(`jobs/${added.id}`, `Added job ${number}: ${added.title}`);
    return added;
  },

  changeJobState(ctx: BaseCtx, id: string, state: Job["state"], why: string): Job {
    const changed = ctx.tables.jobs.change(id, { state });
    ctx.history(`jobs/${id}`, why);
    return changed;
  },
};
