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
import { check, type Infer, initialValues, type Shape } from "./fields.ts";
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
    shownCurrency?: string,
  ): unknown;
  createCompany(companyId: string, details: NewCompany): Who;
  /** Gives a company the modules that were added to the software later, switched off. */
  addNewModules(companyId: string): void;
}

export interface Answer {
  saved: boolean;
  result?: unknown;
  ref?: string;
  changed?: boolean;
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
export function fingerprint(input: unknown): string {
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

/**
 * The page is from before an update. That page shows the reason above the form, which on a phone can
 * be a screen away from the button, so every field that was sent says it too.
 */
function refuseOlderPage(input: unknown): never {
  const sent = typeof input === "object" && input !== null ? Object.keys(input) : [];
  throw new Refusal(
    "conflict",
    "This page is from an older version. Nothing was saved. Copy what you typed, then reload the page. Reloading clears it.",
    Object.fromEntries(
      sent.map((name) => [
        name,
        "Not saved. This page is from before an update. Note what you typed, then reload.",
      ]),
    ),
    { isStale: true },
  );
}

/** As above, but the first press was saved and only its answer got lost. */
function refuseOlderRetry(did: ChangeLog["first"] | null, maySee: Session["maySee"]): never {
  const ref = did && maySee(did.ref) ? did.ref : undefined;
  throw new Refusal(
    "conflict",
    `Your first try was saved${ref ? `: ${did?.text}` : ""}. Nothing more was saved now. This page is from an older version, so reload it to see what is there.`,
    {},
    { isStale: true, ...(ref && { ref }) },
  );
}

/** Whether what is wrong with it is a field that the page did not know about. */
function lacksField(error: unknown, input: unknown): boolean {
  if (!(error instanceof Refusal) || typeof input !== "object" || input === null) return false;
  return Object.keys(error.fields).some((path) => !Object.hasOwn(input, path.split(".")[0] ?? ""));
}

function takesMoney(shape: Shape): boolean {
  return Object.values(shape).some(
    (field) => field.kind === "money" || (field.item && takesMoney(field.item)),
  );
}

export function createEngine(options: EngineOptions): Engine {
  const { modules, storage, clock = () => new Date(), newId = randomId } = options;
  const setup = { modules, storage, clock, newId };

  /**
   * Checking a number never does the work. If the request is still in transit, close its
   * number in the SAME transaction as the lookup. A late arrival then cannot do it either.
   * The normal checks for person, module and role come first, just as for a retry.
   */
  function settle(session: Session, who: Who, action: string, key: string): Answer {
    const rows = (table: string) => companyTable(storage, who.companyId, table);
    const receipts = rows("base_receipts");
    const receipt = receipts.find(key);
    const operation = `${who.personId}:${action}`;
    if (!receipt) {
      receipts.add(
        key,
        { operation: `closed:${operation}`, sent: "", result: null, did: null },
        clock().toISOString(),
      );
      return { saved: false };
    }
    if (receipt.operation === `closed:${operation}`) return { saved: false };
    if (receipt.operation !== operation)
      return refuse("conflict", "That number belongs to a different save.");
    const first = receipt.did as ChangeLog["first"] | null;
    // Settings share a history. Changing another module is not a change to this one.
    const changed = first?.moduleId
      ? rows("base_modules").find(first.moduleId)?.version !== first.version
      : Boolean(
          first?.last && rows("base_history").list({ ref: first.ref }).at(-1)?.id !== first.last,
        );
    const ref =
      first && (session.maySee(first.ref) || first.ref.startsWith("settings/"))
        ? first.ref.startsWith("people/")
          ? "settings/people"
          : first.ref
        : undefined;
    return { saved: true, result: receipt.result, ref, changed };
  }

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
    if (log.first && (name === "base.saveModuleSettings" || name === "base.setModule")) {
      const moduleId = (input as { id: string }).id;
      const version = companyTable(storage, who.companyId, "base_modules").find(moduleId)?.version;
      Object.assign(log.first, { moduleId, version });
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
    shownCurrency?: string,
  ) {
    // A distinct address: even an older server cannot mistake a check for an action.
    const checking = moduleId === "receipt" && name === "check";
    if (checking) {
      const target = input as { moduleId?: string; name?: string } | null;
      if (typeof target?.moduleId !== "string" || typeof target.name !== "string" || !receiptKey)
        return refuse("invalid", "Choose a save to check.");
      moduleId = target.moduleId;
      name = target.name;
    }
    const module = modules.find(({ schema }) => schema.id === moduleId);
    const isAction = module !== undefined && Object.hasOwn(module.actions, name);
    const operations = isAction ? module.actions : (module?.queries ?? {});
    const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;

    const work = () => {
      const session = createSession(setup, who, isAction);
      const { isOn, contextFor, log, maySee } = session;
      if (isAction) session.assertShownTo(shownTo);
      if (!module || !operation) return refuse("missing", "There is no such page or action.");
      if (!isOn(moduleId)) {
        const lost = isAction && !checking ? ", so nothing was saved" : "";
        const message = `${module.schema.name} is turned off${lost}. An owner can turn it on again in Settings.`;
        return refuse("missing", message);
      }
      const ctx = contextFor(module);
      if (!ctx.can("see") || !ctx.can(operation.permission)) {
        return refuse("forbidden", "Your role does not allow this.");
      }
      if (checking && receiptKey) {
        if (!isAction) return refuse("missing", "There is no such action.");
        return settle(session, who, `${moduleId}.${name}`, receiptKey);
      }
      if (!isAction) return operation.run(ctx, check(operation.input, input));

      // Every page since 0.1.1 says which currency it shows. One that does not is older.
      const isOlder = shownCurrency === undefined;
      const receipt =
        isOlder && receiptKey
          ? companyTable(storage, who.companyId, "base_receipts").find(receiptKey)
          : undefined;
      // A press that was already saved goes on, and gets its first answer.
      if (isOlder && !receipt && takesMoney(operation.input)) refuseOlderPage(input);
      let checked: Infer<Shape>;
      try {
        // What is only looked up can be any day. What is saved cannot.
        checked = check(operation.input, input, ctx.today);
      } catch (error) {
        // An older page may lack newer fields, and the person cannot fill those in.
        if (receipt?.operation === `${who.personId}:${moduleId}.${name}`) {
          refuseOlderRetry(receipt.did as ChangeLog["first"] | null, maySee);
        }
        if (isOlder && receiptKey && lacksField(error, input)) refuseOlderPage(input);
        throw error;
      }

      const once = { who, name: `${moduleId}.${name}`, receiptKey, input: checked };
      return runOnce(session, once, () => {
        // Settings borrow their shape from the selected module. Never infer the
        // currency of a missing or late submission from today's settings.
        const settings =
          moduleId === base.id && name === "saveModuleSettings"
            ? ctx.modules.find(({ id }) => id === checked.id)?.settings
            : undefined;
        const changing =
          moduleId === base.id &&
          name === "saveCompany" &&
          checked.currency !== ctx.company.currency;
        if (changing || takesMoney(settings ?? operation.input)) {
          if (shownCurrency === undefined) refuseOlderPage(input);
          const record =
            !operation.newDraft && typeof checked.id === "string" && moduleId !== base.id
              ? ctx.collect.currencyOf(`${moduleId}/${checked.id}`)
              : undefined;
          const currency = record ?? ctx.company.currency;
          if (shownCurrency !== currency) {
            throw new Refusal(
              "conflict",
              `The currency is now ${currency}. Nothing was saved. Check the amounts before saving again.`,
              {},
              { isStale: true },
            );
          }
        }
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
