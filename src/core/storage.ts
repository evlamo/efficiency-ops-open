/*
 * The small set of operations both storages offer. The memory one below runs
 * the demo, src/server/sqlite.ts runs the server. One test suite covers both.
 */

export interface Stamps {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type Row = Stamps & Record<string, unknown>;

export interface Storage {
  find(companyId: string, table: string, id: string): Row | undefined;
  /** Rows whose fields equal the given ones, oldest first. */
  list(companyId: string, table: string, where?: Record<string, unknown>): Row[];
  add(companyId: string, table: string, row: Row): void;
  replace(companyId: string, table: string, row: Row): void;
  remove(companyId: string, table: string, id: string): void;
  /** Runs the work and keeps all of it, or none of it if it throws. */
  transaction<T>(work: () => T): T;
}

export type MemoryDump = Record<string, Row[]>;

export interface MemoryStorage extends Storage {
  dump(): MemoryDump;
}

export function createMemoryStorage(saved: MemoryDump = {}): MemoryStorage {
  const tables = new Map<string, Map<string, Row>>();
  let undo: (() => void)[] | null = null;

  const tableFor = (companyId: string, table: string) => {
    const key = `${companyId}/${table}`;
    const found = tables.get(key) ?? new Map<string, Row>();
    tables.set(key, found);
    return found;
  };

  /** Puts a whole table back as it was, so the order of rows survives too. */
  const remember = (rows: Map<string, Row>) => {
    if (!undo) return;
    const before = [...rows];
    undo.push(() => {
      rows.clear();
      for (const [id, row] of before) rows.set(id, row);
    });
  };

  for (const [key, rows] of Object.entries(saved)) {
    tables.set(key, new Map(rows.map((row) => [row.id, row])));
  }

  return {
    find: (companyId, table, id) => structuredClone(tableFor(companyId, table).get(id)),

    list(companyId, table, where = {}) {
      const wanted = Object.entries(where);
      const rows = [...tableFor(companyId, table).values()];
      return structuredClone(
        rows.filter((row) => wanted.every(([key, value]) => row[key] === value)),
      );
    },

    add(companyId, table, row) {
      const rows = tableFor(companyId, table);
      if (rows.has(row.id)) throw new Error(`${table} already has a row "${row.id}"`);
      remember(rows);
      rows.set(row.id, structuredClone(row));
    },

    replace(companyId, table, row) {
      const rows = tableFor(companyId, table);
      if (!rows.has(row.id)) throw new Error(`${table} has no row "${row.id}"`);
      remember(rows);
      rows.set(row.id, structuredClone(row));
    },

    remove(companyId, table, id) {
      const rows = tableFor(companyId, table);
      remember(rows);
      rows.delete(id);
    },

    transaction(work) {
      if (undo) throw new Error("A transaction is already running");
      undo = [];
      try {
        return work();
      } catch (error) {
        for (const step of undo.reverse()) step();
        throw error;
      } finally {
        undo = null;
      }
    },

    dump: () => Object.fromEntries([...tables].map(([key, rows]) => [key, [...rows.values()]])),
  };
}
