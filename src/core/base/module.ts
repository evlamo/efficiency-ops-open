import { type Ctx, defineModule } from "../contract.ts";
import type { Attention, RecordSummary } from "../links.ts";
import { formatMoney, totalsOf } from "../money.ts";
import { actions } from "./actions.ts";
import { offers } from "./links.ts";
import { queries } from "./queries.ts";
import { sample } from "./sample.ts";
import { base } from "./schema.ts";
import { JOB_STATES } from "./tables.ts";

const JOB_TONES = { open: "info", done: "good", cancelled: "neutral" } as const;

/** Reads a base ref such as "jobs/abc". */
function describe(ctx: Ctx<typeof base>, ref: string): RecordSummary | null {
  const [kind, id = ""] = ref.split("/");
  if (kind === "jobs") {
    const job = ctx.tables.jobs.find(id);
    if (!job) return null;
    const title = `${job.number} ${job.title}`;
    return { ref, title, state: JOB_STATES[job.state], tone: JOB_TONES[job.state] };
  }
  if (kind === "customers" && ctx.can("customers")) {
    const customer = ctx.tables.customers.find(id);
    return customer ? { ref, title: customer.name, state: "Customer", tone: "neutral" } : null;
  }
  if ((kind === "people" || kind === "settings") && ctx.can("settings")) {
    return { ref, title: "Settings", state: "", tone: "neutral" };
  }
  return null;
}

/** Cancelled jobs whose quote was won and never billed. Reopening the job or the deal settles it. */
function attention(ctx: Ctx<typeof base>): Attention[] {
  if (!ctx.can("jobs")) return [];
  return ctx.tables.jobs.list({ state: "cancelled" }).flatMap((job) => {
    if (!job.sourceRef || !ctx.collect.describe(job.sourceRef)) return [];
    const quote = ctx.collect
      .workOf(job)
      .filter((line) => line.ref === job.sourceRef && !line.holder);
    if (quote.length === 0) return [];
    const currency = ctx.collect.currencyOf(job.sourceRef) ?? ctx.company.currency;
    const price = formatMoney(totalsOf(quote, 0).subtotalCents, currency);
    return {
      ref: `jobs/${job.id}`,
      text: `${job.number} was canceled, but its deal is still won`,
      detail: `${price} before tax will not be billed. Reopen the job or the deal`,
      tone: "warn",
    };
  });
}

/** Customers, jobs, people and settings. Follows the module contract, but is always on. */
export default defineModule({
  schema: base,
  queries,
  actions,
  offers,
  lists: { attention, describe },
  sample,
});
