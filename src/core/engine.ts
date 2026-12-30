/*
 * Every read and every change goes through engine.run, in the browser demo and
 * on the server alike. It checks who is asking, whether the module is on,
 * whether their role allows it and whether the input is right. Then it runs
 * the code in one transaction, so an action happens completely or not at all.
 */
import { base } from "./base/schema.ts";
import { companyInput } from "./base/tables.ts";
import type { AnyModule } from "./contract.ts";
import { isTimeZone } from "./days.ts";
import { check, type Infer, initialValues } from "./fields.ts";
import { randomId } from "./random.ts";
import { Refusal, refuse } from "./refusal.ts";
import type { Role } from "./roles.ts";
import { createSession, type Session } from "./session.ts";
import type { Storage } from "./storage.ts";
import { type ChangeLog, companyTable } from "./tables.ts";

export { randomId };

export interface Who {
  companyId: string;
  personId: string;
}

export interface EngineOptions {
  /** The base module first, then the others in menu order. */
  modules: readonly AnyModule[];
  storage: Storage;
  clock?: () => Date;
  newId?: (table: string) => string;
}

export interface NewCompany {
  /** Anything left out gets the usual starting value. */
  company: Partial<Infer<typeof companyInput>> & { name: string };
  owner: { name: string; email: string };
  /** Ids of the modules to turn on. */
  modules: readonly string[];
}

export interface Engine {
  readonly modules: readonly AnyModule[];
  /**
   * Runs one query or action. With a receipt key, sending the same action
   * twice does it once and returns the first result again. "shownTo" is the
   * person whose name is on the screen. An action is refused when that is not
   * "who". It is only compared: "who" alone decides who acts.
   */
  run(
    who: Who,
    moduleId: string,
    name: string,
    input: unknown,
    receiptKey?: string,
    shownTo?: string,
  ): unknown;
  createCompany(companyId: string, details: NewCompany): Who;
  /** Gives a company the modules that were added to the software later, switched off. */
  addNewModules(companyId: string): void;
}

interface Once {
  who: Who;
  name: string;
  receiptKey: string | undefined;
  input: unknown;
}

/**
 * A short stand-in for what was sent, so a receipt does not keep photos twice.
 * Versions are left out: a screen that read the record again sends the same press.
 */
function fingerprint(input: unknown): string {
  const text = JSON.stringify(input, (name, value) => (name === "version" ? undefined : value));
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return `${text.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Whether the input says how old the page was that it comes from. */
function hasVersion(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return false;
  return Object.entries(input).some(([name, value]) => name === "version" || hasVersion(value));
}

/** The first try was saved, but its answer never came, and the person has typed something else since. */
function refuseCorrection(
  did: ChangeLog["first"] | null,
  maySee: Session["maySee"],
  whatNow: string,
): never {
  const ref = did && maySee(did.ref) ? did.ref : undefined;
  const what = ref ? `: ${did?.text}` : "";
  throw new Refusal(
    "conflict",
    `Your first try was saved${what}. What you changed after that was not saved. ${whatNow}`,
    {},
    { isStale: true, ...(ref && { ref }) },
  );
}

export function createEngine(options: EngineOptions): Engine {
  const { modules, storage, clock = () => new Date(), newId = randomId } = options;
  const setup = { modules, storage, clock, newId };

  /**
   * Does the action once. A second request with the same key gets the first
   * result, but only for the same content: the person must not think that a
   * correction was saved when the first try was.
   */
  function runOnce({ log, maySee }: Session, once: Once, act: () => unknown) {
    const { who, name, receiptKey, input } = once;
    if (!receiptKey) return act() ?? null;
    const receipts = companyTable(storage, who.companyId, "base_receipts");
    const operation = `${who.personId}:${name}`;
    const sent = fingerprint(input);
    const receipt = receipts.find(receiptKey);
    if (receipt && receipt.operation !== operation) {
      return refuse("conflict", "This was already sent once. Nothing was saved now. Try again.");
    }
    // A receipt from before receipts kept what was sent counts as the same content.
    if (receipt && (receipt.sent || sent) === sent) return receipt.result;
    const first = receipt?.did as ChangeLog["first"] | null;
    if (receipt && !hasVersion(input)) {
      return refuseCorrection(first, maySee, "Change the saved one, or save again to add another.");
    }

    // Something else, from a page that already shows what the first try did, is a new decision.
    // From an older page it is refused like anything else, and the reason is the first try.
    let result: unknown;
    try {
      result = act() ?? null;
    } catch (error) {
      if (!receipt || !(error instanceof Refusal && error.about.isStale)) throw error;
      return refuseCorrection(first, maySee, "Check what is here now, then try again.");
    }
    const kept = { operation, result, sent, did: log.first ?? null };
    const now = clock().toISOString();
    if (receipt) receipts.replace(receipt, kept, now);
    else receipts.add(receiptKey, kept, now);
    return result;
  }

  function run(
    who: Who,
    moduleId: string,
    name: string,
    input: unknown,
    receiptKey?: string,
    shownTo?: string,
  ) {
    const module = modules.find(({ schema }) => schema.id === moduleId);
    const isAction = module !== undefined && Object.hasOwn(module.actions, name);
    const operations = isAction ? module.actions : (module?.queries ?? {});
    const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;

    const work = () => {
      const session = createSession(setup, who, isAction);
      const { isOn, contextFor, log } = session;
      if (isAction) session.assertShownTo(shownTo);
      if (!module || !operation) return refuse("missing", "There is no such page or action.");
      if (!isOn(moduleId)) {
        const lost = isAction ? ", so nothing was saved" : "";
        const message = `${module.schema.name} is turned off${lost}. An owner can turn it on again in Settings.`;
        return refuse("missing", message);
      }
      const ctx = contextFor(module);
      if (!ctx.can("see") || !ctx.can(operation.permission)) {
        return refuse("forbidden", "Your role does not allow this.");
      }
      const checked = check(operation.input, input);
      if (!isAction) return operation.run(ctx, checked);

      const once = { who, name: `${moduleId}.${name}`, receiptKey, input: checked };
      return runOnce(session, once, () => {
        const result = operation.run(ctx, checked);
        if (log.changes > 0 && log.historyLines === 0) {
          throw new Error(`${moduleId}.${name} changed data without writing history.`);
        }
        return result;
      });
    };
    return isAction ? storage.transaction(work) : work();
  }

  function createCompany(companyId: string, details: NewCompany): Who {
    return storage.transaction(() => {
      const now = clock().toISOString();
      const company = check(companyInput, { ...initialValues(companyInput), ...details.company });
      if (!isTimeZone(company.timeZone)) refuse("invalid", "There is no such time zone.");
      companyTable(storage, companyId, "base_company").add("company", company, now);
      const personId = newId("people");
      const owner = { ...details.owner, role: "owner" satisfies Role, active: true };
      companyTable(storage, companyId, "base_people").add(personId, owner, now);
      addModules(companyId, details.modules);
      return { companyId, personId };
    });
  }

  function addModules(companyId: string, on: readonly string[]): void {
    const rows = companyTable(storage, companyId, "base_modules");
    for (const { schema } of modules) {
      const id: string = schema.id;
      if (id === base.id || rows.find(id)) continue;
      rows.add(id, { on: on.includes(id), settings: {} }, clock().toISOString());
    }
  }

  const addNewModules = (companyId: string) => storage.transaction(() => addModules(companyId, []));

  return { modules, run, createCompany, addNewModules };
}
