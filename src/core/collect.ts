/* Shared lists: each module that is on, and that this person may see, adds its part. */
import type { AnyModule, Collect, Collected, Ctx, Job, Lists, SchemaFacts } from "./contract.ts";
import type { BillableLine, RecordSummary } from "./links.ts";

type AnyCtx = Ctx<SchemaFacts>;

/** Addresses that belong to the base module rather than to a module folder. */
const BASE_PATHS: readonly string[] = ["jobs", "customers", "people", "settings"];

/** Whether this job lets a line be billed. What was done on a cancelled job still can be. */
function allows({ ref, coveredByQuote }: BillableLine, job: Job): boolean {
  if (ref === job.sourceRef) return job.state !== "cancelled";
  return !coveredByQuote || job.billing !== "fixed";
}

export function createCollect(
  allModules: readonly AnyModule[],
  modulesOn: () => readonly AnyModule[],
  contextFor: (module: AnyModule) => AnyCtx,
): Collect {
  function askOne<T>(module: AnyModule, ask: (lists: Lists<SchemaFacts>, ctx: AnyCtx) => T) {
    const ctx = contextFor(module);
    return module.lists && ctx.can("see") ? ask(module.lists, ctx) : undefined;
  }

  function askAll<T>(
    ask: (lists: Lists<SchemaFacts>, ctx: AnyCtx) => T | undefined,
  ): Collected<T>[] {
    return modulesOn().flatMap((module) => {
      const value = askOne(module, ask);
      const { id, name } = module.schema;
      return value === undefined ? [] : [{ moduleId: id, moduleName: name, value }];
    });
  }

  function describeIn(modules: readonly AnyModule[], ref: string): RecordSummary | null {
    const [first = "", id = ""] = ref.split("/");
    const isBase = BASE_PATHS.includes(first);
    const owner = modules.find(({ schema }) => schema.id === (isBase ? "base" : first));
    if (!owner) return null;
    return askOne(owner, (lists, ctx) => lists.describe?.(ctx, isBase ? ref : id)) ?? null;
  }

  return {
    attention: () => askAll((lists, ctx) => lists.attention?.(ctx)),
    figures: () => askAll((lists, ctx) => lists.figures?.(ctx)),
    related: (to) => askAll((lists, ctx) => lists.related?.(ctx, to)),

    billable(customerId) {
      return askAll((lists, ctx) =>
        lists
          .billable?.(ctx, customerId)
          .filter((line) => ctx.claims.holder(line.ref) === null)
          .filter((line) => line.jobId === null || allows(line, ctx.base.job(line.jobId))),
      );
    },

    workOf(job) {
      const ofJob = (lists: Lists<SchemaFacts>, ctx: AnyCtx) =>
        (lists.billable?.(ctx, job.customerId) ?? [])
          .filter((line) => line.jobId === job.id)
          .map((line) => ({ ...line, holder: ctx.claims.holder(line.ref) }));
      return allModules.flatMap((module) => askOne(module, ofJob) ?? []);
    },

    currencyAmounts() {
      return allModules.flatMap(
        (module) => askOne(module, (lists, ctx) => lists.currencyAmounts?.(ctx)) ?? [],
      );
    },

    guide() {
      const steps = askAll((lists, ctx) => lists.guide?.(ctx)).flatMap(({ value }) => value);
      return steps.sort((a, b) => a.order - b.order);
    },

    describe: (ref) => describeIn(modulesOn(), ref),
    currencyOf: (ref) => describeIn(allModules, ref)?.currency,
    titleOf(ref) {
      const record = describeIn(allModules, ref);
      return record?.fullTitle ?? record?.title ?? null;
    },
  };
}
