/* Everything one request may touch: one person, one company, one moment. */
import { base } from "./base/schema.ts";
import { createCollect } from "./collect.ts";
import type { AnyModule, Claims, Company, Ctx, Person, SchemaFacts } from "./contract.ts";
import { dayOf } from "./days.ts";
import type { EngineOptions, Who } from "./engine.ts";
import { initialValues } from "./fields.ts";
import type { Events } from "./links.ts";
import { Refusal, refuse } from "./refusal.ts";
import { assertMayWrite, type ChangeLog, companyTable, moduleTable } from "./tables.ts";

type AnyCtx = Ctx<SchemaFacts>;

const MINE = "You did this in another tab or on another device: ";

/** Jobs and released work cannot be reconstructed later by a module that was off. */
const JOB_NEWS: keyof Events = "job.changed";

export interface Session {
  isOn(moduleId: string): boolean;
  contextFor(module: AnyModule): AnyCtx;
  log: ChangeLog;
  maySee(ref: string): boolean;
  /** Turns the action down when the screen it came from was drawn for someone else. */
  assertShownTo(personId: string | undefined): void;
}

export function createSession(
  setup: Required<EngineOptions>,
  who: Who,
  mayWrite: boolean,
): Session {
  const { modules, storage, clock, newId } = setup;
  const rowsOf = (table: string) => companyTable(storage, who.companyId, table);
  const moment = clock();
  const now = moment.toISOString();
  const log: ChangeLog = { mayWrite, changes: 0, historyLines: 0 };

  const company = rowsOf("base_company").find("company") as Company | undefined;
  const person = rowsOf("base_people").find(who.personId) as Person | undefined;
  if (!company || !person?.active) return refuse("signedOut", "Please sign in again.");
  const { role, name: personName } = person;
  const today = dayOf(moment, company.timeZone);

  const moduleRows = rowsOf("base_modules");
  const isOn = (id: string) => id === base.id || moduleRows.find(id)?.on === true;
  const modulesOn = () => modules.filter(({ schema }) => isOn(schema.id));

  function history(ref: string, text: string): void {
    assertMayWrite(log, "history");
    log.historyLines += 1;
    const id = newId("history");
    log.first ??= { ref, text, last: id };
    if (log.first.ref === ref) log.first.last = id;
    rowsOf("base_history").add(id, { ref, text, personId: who.personId, personName }, now);
  }

  /** Who changed the record last and how, if this person may read its history. */
  function lastChange(ref: string): string {
    if (!collect.describe(ref)) return "";
    const line = rowsOf("base_history").list({ ref }).at(-1);
    if (!line) return "";
    // "You: Changed it. Nothing was saved." would sound as if it was about the save just refused.
    const isMine = line.personId === who.personId;
    const text = String(line.text);
    const summary = text.length > 160 ? `${text.slice(0, 160)}... See History` : text;
    return `${isMine ? MINE : `${line.personName}: `}${summary}. `;
  }

  function outOfDate(ref: string, nowIs?: string): never {
    const what = nowIs ? `${nowIs} ` : lastChange(ref);
    const where = what.startsWith(MINE) ? " from this page" : "";
    const message = `This changed while you had it open. ${what}Nothing was saved${where}. Check what is here now, then try again.`;
    throw new Refusal("conflict", message, {}, { isStale: true });
  }

  /** The record as history names it. Settings share one page, so they have no line of their own. */
  function refOf(moduleId: string, table: string, id: string): string {
    if (moduleId !== base.id) return `${moduleId}/${id}`;
    return table === "company" ? "settings/company" : `${table}/${id}`;
  }

  function nextNumber(series: string, first: number): number {
    assertMayWrite(log, "counters");
    const counters = rowsOf("base_counters");
    const row = counters.find(series);
    const number = Math.max(Number(row?.next ?? first), first);
    if (row) counters.replace(row, { next: number + 1 }, now);
    else counters.add(series, { next: number + 1 }, now);
    return number;
  }

  const claimRows = rowsOf("base_claims");
  const claims: Claims = {
    holder: (ref) => (claimRows.find(ref)?.holder as string | undefined) ?? null,
    line(ref) {
      const holder = claims.holder(ref);
      if (!holder) return null;
      const [moduleId, id] = holder.split("/");
      const module = modules.find(({ schema }) => schema.id === moduleId);
      if (!module || !id || !module.lists?.billedLine) return null;
      const ctx = contextFor(module);
      return ctx.can("see") ? module.lists.billedLine(ctx, id, ref) : null;
    },
    take(ref, holder) {
      assertMayWrite(log, "claims");
      const current = claims.holder(ref);
      if (current === holder) return;
      if (current) refuse("conflict", "Some of this work is already on another invoice.");
      emit("work.taken", { ref });
      claimRows.add(ref, { holder }, now);
    },
    release(holder, refs) {
      assertMayWrite(log, "claims");
      for (const { id } of claimRows.list({ holder })) {
        if (refs && !refs.includes(id)) continue;
        emit("work.released", { ref: id });
        claimRows.remove(id);
      }
    },
  };

  function emit(event: string, payload: unknown): void {
    const all = event === JOB_NEWS || event === "work.released";
    for (const module of all ? modules : modulesOn()) {
      const listeners = (module.on ?? {}) as Record<string, (ctx: AnyCtx, what: unknown) => void>;
      listeners[event]?.(contextFor(module), payload);
    }
  }

  /** The module's offers with their first argument, the context, already filled in. */
  function offersOf(module: AnyModule | undefined): Record<string, unknown> {
    if (!module?.offers) return {};
    const ctx = contextFor(module);
    const offers = Object.entries(module.offers);
    return Object.fromEntries(
      offers.map(([name, offer]) => [name, (...rest: unknown[]) => offer(ctx, ...rest)]),
    );
  }

  const contexts = new Map<string, AnyCtx>();

  function contextFor(module: AnyModule): AnyCtx {
    const schema: SchemaFacts = module.schema;
    const known = contexts.get(schema.id);
    if (known) return known;

    const tables = Object.keys(schema.tables).map((name) => {
      const rows = rowsOf(`${schema.id}_${name}`);
      const stale = (id: string) => outOfDate(refOf(schema.id, name, id));
      return [name, moduleTable(rows, name, now, () => newId(name), log, stale)];
    });
    const ctx = {
      now,
      today,
      person,
      company,
      tables: Object.fromEntries(tables),
      claims,
      collect,
      history,
      outOfDate,
      emit,
      nextNumber: (series: string, first: number) => nextNumber(`${schema.id}.${series}`, first),
      can: (permission: string) => schema.permissions[permission]?.roles.includes(role) ?? false,
      // Worked out when asked, because an action can turn a module on or change its settings.
      get base() {
        return offersOf(modules.find((other) => other.schema.id === base.id));
      },
      get links() {
        const offering = modulesOn().filter(({ offers }) => offers);
        return Object.fromEntries(offering.map((other) => [other.schema.id, offersOf(other)]));
      },
      get settings() {
        const saved = moduleRows.find(schema.id)?.settings as object | undefined;
        return { ...initialValues(schema.settings), ...saved };
      },
      get modules() {
        return modules
          .filter((other) => other.schema.id !== base.id)
          .map(({ schema: { id, name, settings } }) => ({ id, name, on: isOn(id), settings }));
      },
    } as unknown as AnyCtx;
    contexts.set(schema.id, ctx);
    return ctx;
  }

  const collect = createCollect(modules, modulesOn, contextFor);

  function assertShownTo(personId: string | undefined): void {
    if (personId === undefined || personId === who.personId) return;
    throw new Refusal(
      "conflict",
      `${personName} is signed in now, so nothing was saved under your name. Switch back to yourself in another window, then try again.`,
      {},
      { isOtherPerson: true },
    );
  }

  return {
    isOn,
    contextFor,
    log,
    maySee: (ref) => collect.describe(ref) !== null,
    assertShownTo,
  };
}
