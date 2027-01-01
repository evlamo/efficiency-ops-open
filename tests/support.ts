/* A small company with one person per role, for tests of rules. */
import { DatabaseSync } from "node:sqlite";
import type { AnyModule } from "../src/core/contract.ts";
import { createEngine, type Engine, type Who } from "../src/core/engine.ts";
import { Refusal, type RefusalKind } from "../src/core/refusal.ts";
import type { Role } from "../src/core/roles.ts";
import { buildSample } from "../src/core/sample.ts";
import { createMemoryStorage, type MemoryStorage, type Storage } from "../src/core/storage.ts";
import { loadModules } from "../src/server/modules.ts";
import { createSqliteStorage } from "../src/server/sqlite.ts";
import { justRead } from "./just-read.ts";

export const allModules = await loadModules();
export const moduleIds: string[] = allModules
  .map(({ schema }) => schema.id)
  .filter((id) => id !== "base");

export const storages: Record<string, () => Storage> = {
  memory: () => createMemoryStorage(),
  sqlite: () => createSqliteStorage(new DatabaseSync(":memory:"), allModules),
};

export interface TestCompany {
  engine: Engine;
  storage: Storage;
  owner: Who;
  /**
   * Runs an operation such as "invoices.send" as one of the three people. A version that is left
   * out is the newest one, as on a page that was just read.
   */
  as(role: Role, operation: string, input?: object, receiptKey?: string): never;
  /** Moves the clock forward. */
  wait(days: number): void;
  customerId: string;
}

interface TestOptions {
  storage?: Storage;
  /** Modules to turn on. All of them when left out. */
  on?: readonly string[];
  companyId?: string;
  modules?: readonly AnyModule[];
}

/** Matches a refusal of one kind, for assert.throws. */
export const refusal = (kind: RefusalKind) => (error: unknown) =>
  error instanceof Refusal && error.kind === kind;

/** Comes before what this same person did. It must not read as if it was about this page. */
export const BY_ME = "You did this in another tab or on another device: ";

/** What a page that is behind gets to hear. "last" is the newest line of the history. */
export const changedMeanwhile = (last: string) =>
  `This changed while you had it open. ${last}. ` +
  `Nothing was saved${last.startsWith(BY_ME) ? " from this page" : ""}. ` +
  "Check what is here now, then try again.";

/** For what is not there, and for what this person may not know about. */
export const NOT_HERE = "This is not here anymore. It was deleted, or the address is wrong.";
export const NOT_HERE_TO_CHANGE =
  "This was deleted, so nothing was saved. Make a new one if you still need it.";

/** Tuesday 10 March 2026, 10:00 in New York. */
const START = new Date("2026-03-10T14:00:00Z").getTime();

export function testCompany(options: TestOptions = {}): TestCompany {
  const { storage = createMemoryStorage(), on, companyId = "acme", modules = allModules } = options;
  let now = START;
  const engine = createEngine({ modules, storage, clock: () => new Date(now) });
  const owner = engine.createCompany(companyId, {
    company: { name: "Test Company", taxPercent: 800 },
    owner: { name: "Olive Owner", email: "olive@example.com" },
    modules: on ?? modules.map(({ schema }) => schema.id as string),
  });

  const people: Record<Role, Who> = { owner, manager: owner, field: owner };
  const as = (role: Role, operation: string, input: object = {}, receiptKey?: string) => {
    const [moduleId = "", name = ""] = operation.split(".");
    // Results differ per operation, so each test says what it expects by how it uses the result.
    const seen = justRead({ engine, storage, owner }, operation, input);
    const paper =
      operation === "invoices.recordPayment" && "id" in input
        ? storage.find(companyId, "invoices_invoices", String(input.id))
        : undefined;
    const shown = paper?.currency ?? storage.find(companyId, "base_company", "company")?.currency;
    return engine.run(
      people[role],
      moduleId,
      name,
      seen,
      receiptKey,
      undefined,
      String(shown),
    ) as never;
  };
  const addPerson = (role: Role, name: string): Who => {
    const input = { name, role, email: `${role}@example.com` };
    const person: { id: string } = as("owner", "base.addPerson", input);
    return { companyId, personId: person.id };
  };
  people.manager = addPerson("manager", "Mina Manager");
  people.field = addPerson("field", "Finn Field");
  const customer: { id: string } = as("owner", "base.addCustomer", { name: "First Customer" });

  return {
    engine,
    storage,
    owner,
    as,
    wait: (days) => {
      now += days * 86_400_000;
    },
    customerId: customer.id,
  };
}

/** The demo company as a visitor would find it at the given moment. */
export function sampleAt<S extends Storage = MemoryStorage>(
  now: Date,
  storage: S = createMemoryStorage() as unknown as S,
) {
  const owner = buildSample({ modules: allModules, storage, now, timeZone: "America/New_York" });
  const engine = createEngine({ modules: allModules, storage, clock: () => now });
  return { engine, storage, owner };
}
