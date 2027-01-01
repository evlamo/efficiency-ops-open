/* How module code reads and writes the rows of one company. */
import type { Table } from "./contract.ts";
import { refuse } from "./refusal.ts";
import type { Row, Storage } from "./storage.ts";

/** Keeps count of what a request did, so the engine can insist on history. */
export interface ChangeLog {
  mayWrite: boolean;
  changes: number;
  historyLines: number;
  /** The first line the action wrote, kept with its receipt. */
  first?: { ref: string; text: string; last: string; moduleId?: string; version?: number };
}

export interface CompanyTable {
  find(id: string): Row | undefined;
  list(where?: Record<string, unknown>): Row[];
  add(id: string, values: object, now: string): Row;
  replace(row: Row, values: object, now: string): Row;
  remove(id: string): void;
}

/** One table of one company, without checks. For the engine only, never handed to a module. */
export function companyTable(storage: Storage, companyId: string, table: string): CompanyTable {
  return {
    find: (id) => storage.find(companyId, table, id),
    list: (where) => storage.list(companyId, table, where),
    add(id, values, now) {
      const row = { ...values, id, version: 1, createdAt: now, updatedAt: now };
      storage.add(companyId, table, row);
      return row;
    },
    replace(row, values, now) {
      const next = { ...row, ...values, id: row.id, version: row.version + 1, updatedAt: now };
      storage.replace(companyId, table, next);
      return next;
    },
    remove: (id) => storage.remove(companyId, table, id),
  };
}

export function assertMayWrite(log: ChangeLog, table: string): void {
  if (!log.mayWrite) throw new Error(`A query tried to change ${table}. Only actions may do that.`);
}

/** The table a module gets: counts changes, refuses late edits, stops queries from writing. */
export function moduleTable<R extends Row>(
  rows: CompanyTable,
  name: string,
  now: string,
  newId: () => string,
  log: ChangeLog,
  /** Turns the action down because this row is not what the person saw. */
  outOfDate: (id: string) => never,
): Table<R> {
  const missing = () =>
    refuse(
      "missing",
      log.mayWrite
        ? "This was deleted, so nothing was saved. Make a new one if you still need it."
        : "This is not here anymore. It was deleted, or the address is wrong.",
    );
  const get = (id: string, seenVersion?: number) => {
    const row = rows.find(id) ?? missing();
    if (seenVersion !== undefined && seenVersion !== row.version) outOfDate(id);
    return row as R;
  };
  const recordChange = () => {
    assertMayWrite(log, name);
    log.changes += 1;
  };
  return {
    get,
    find: (id) => rows.find(id) as R | undefined,
    list: (where) => rows.list(where) as R[],
    add(values) {
      recordChange();
      return rows.add(newId(), values, now) as R;
    },
    change(id, values, seenVersion) {
      const row = get(id, seenVersion);
      recordChange();
      return rows.replace(row, values, now) as R;
    },
    remove(id, seenVersion) {
      if (seenVersion !== undefined) get(id, seenVersion);
      recordChange();
      rows.remove(id);
    },
  };
}
