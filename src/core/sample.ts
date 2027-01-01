/* Builds the demo company by running real actions with the clock turned back. */
import { sampleCompany } from "./base/sample.ts";
import type { AnyModule, SampleStep } from "./contract.ts";
import { dayOf, momentAt, workday } from "./days.ts";
import { createEngine, type Who } from "./engine.ts";
import type { Storage } from "./storage.ts";

export const SAMPLE_COMPANY_ID = "sample";

export interface SampleOptions {
  modules: readonly AnyModule[];
  storage: Storage;
  now: Date;
  timeZone: string;
}

/** Fills an empty storage and returns the owner. Every module starts switched on. */
export function buildSample({ modules, storage, now, timeZone }: SampleOptions): Who {
  const today = dayOf(now, timeZone);
  const t = { workday: (offset: number) => workday(today, offset) };
  let moment = momentAt(workday(today, -60), "08:00", timeZone);
  let nextId: string = sampleCompany.ownerId;
  let counter = 0;

  const newId = (table: string) => {
    counter += 1;
    // History has its own ids, so a step's name goes to the record it made.
    if (table === "history") return `history-${counter}`;
    const id = nextId || `sample-${counter}`;
    nextId = "";
    return id;
  };
  const engine = createEngine({ modules, storage, clock: () => moment, newId });
  const owner = engine.createCompany(SAMPLE_COMPANY_ID, {
    company: { ...sampleCompany.company, timeZone },
    owner: sampleCompany.owner,
    modules: modules.map(({ schema }) => schema.id as string),
  });

  const steps = modules.flatMap((module) => module.sample?.(t) ?? []);
  const inOrder = steps
    .map((step) => ({ step, at: momentAt(step.day, step.time, timeZone) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  for (const { step, at } of inOrder) {
    if (at >= now) throw new Error(`Sample step "${step.run}" is in the future`);
    moment = at;
    nextId = step.as ?? "";
    runStep(step);
  }
  return owner;

  function runStep(step: SampleStep): void {
    const [moduleId = "", action = ""] = step.run.split(".");
    const who = { companyId: SAMPLE_COMPANY_ID, personId: step.by };
    try {
      const query = action === "sendQuote" ? "deal" : action === "sendInvoice" ? "invoice" : null;
      const seen = query
        ? (engine.run(who, moduleId, query, { id: step.input.id }) as { review: string })
        : null;
      const input = seen ? { review: seen.review, ...step.input } : step.input;
      engine.run(who, moduleId, action, input, undefined, step.by, sampleCompany.company.currency);
    } catch (error) {
      const about = `Sample step "${step.run}" by ${step.by} on ${step.day}`;
      throw new Error(`${about} failed: ${error}`, { cause: error });
    }
  }
}
