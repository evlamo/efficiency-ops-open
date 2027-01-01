/* Storage on SQLite, built into Node. Tables come from the module schemas. */
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { AnyModule, Company, Customer, Fill } from "../core/contract.ts";
import { type Field, type FieldKind, initialValues, type Shape } from "../core/fields.ts";
import { randomId } from "../core/random.ts";
import type { Row, Storage } from "../core/storage.ts";

const NUMBERS: readonly FieldKind[] = ["money", "quantity", "percent", "whole", "flag"];
const AS_JSON: readonly FieldKind[] = ["list", "data"];
const INDEXED: readonly FieldKind[] = ["id", "ref"];
const STAMP_COLUMNS = ["id", "version", "createdAt", "updatedAt"];

type Tables = Map<string, Shape>;
type FillRow = (
  row: Row,
  company: Company,
  settings: object,
  customer: (id: string) => Customer,
) => Fill<Row> | null;

const quote = (name: string) => `"${name}"`;
const typeOf = (field: Field) => (NUMBERS.includes(field.kind) ? "INTEGER" : "TEXT");

function toColumn(field: Field | undefined, value: unknown): SQLInputValue {
  if (field && AS_JSON.includes(field.kind)) return JSON.stringify(value);
  if (field?.kind === "flag") return value ? 1 : 0;
  return value as SQLInputValue;
}

function fromColumn(field: Field, value: unknown): unknown {
  if (AS_JSON.includes(field.kind)) return JSON.parse(String(value));
  return field.kind === "flag" ? value === 1 : value;
}

function literal(value: SQLInputValue): string {
  return typeof value === "string" ? `'${value.replaceAll("'", "''")}'` : String(value);
}

function tablesOf(modules: readonly AnyModule[]): Tables {
  return new Map(
    modules.flatMap(({ schema }) =>
      Object.entries(schema.tables as Record<string, Shape>).map(
        ([name, shape]): [string, Shape] => [`${schema.id}_${name}`, shape],
      ),
    ),
  );
}

function columnFor(name: string, field: Field): string {
  const needed = field.optional && field.initial === null ? "" : " NOT NULL";
  return `${quote(name)} ${typeOf(field)}${needed} DEFAULT ${literal(toColumn(field, field.initial))}`;
}

function createTable(db: DatabaseSync, table: string, shape: Shape): void {
  const columns = Object.entries(shape).map(([name, field]) => columnFor(name, field));
  db.exec(`CREATE TABLE ${quote(table)} (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    ${columns.map((column) => `${column},`).join("\n    ")}
    UNIQUE (companyId, id)
  ) STRICT`);
}

function addIndexes(db: DatabaseSync, table: string, shape: Shape): void {
  for (const [name, field] of Object.entries(shape)) {
    if (!INDEXED.includes(field.kind)) continue;
    const index = quote(`${table}_${name}`);
    db.exec(`CREATE INDEX IF NOT EXISTS ${index} ON ${quote(table)} (companyId, ${quote(name)})`);
  }
}

const KEEP_HISTORY = `
  CREATE TRIGGER IF NOT EXISTS history_no_change BEFORE UPDATE ON base_history
    BEGIN SELECT RAISE(ABORT, 'History cannot be changed'); END;
  CREATE TRIGGER IF NOT EXISTS history_no_delete BEFORE DELETE ON base_history
    BEGIN SELECT RAISE(ABORT, 'History cannot be deleted'); END;`;

/**
 * Makes the tables match the modules. New tables and new fields are added. A
 * field whose type changed stops the start, because guessing could lose data.
 * New fields and what older rows get in them are written together or not at all.
 */
function matchTables(
  db: DatabaseSync,
  tables: Tables,
  beforeChange: () => void,
  fill: (table: string) => void,
): void {
  const missing: [table: string, name: string, field: Field][] = [];
  for (const [table, shape] of tables) {
    const columns = db.prepare(`PRAGMA table_info(${quote(table)})`).all();
    if (columns.length === 0) {
      createTable(db, table, shape);
      continue;
    }
    for (const [name, field] of Object.entries(shape)) {
      const column = columns.find((candidate) => candidate.name === name);
      if (!column) missing.push([table, name, field]);
      else if (column.type !== typeOf(field)) {
        throw new Error(
          `The field ${table}.${name} changed from ${column.type} to ${typeOf(field)}. ` +
            "This version cannot open the data file. Your data was not changed.",
        );
      }
    }
  }
  if (missing.length > 0) beforeChange();
  inTransaction(db, () => {
    for (const [table, name, field] of missing) {
      db.exec(`ALTER TABLE ${quote(table)} ADD COLUMN ${columnFor(name, field)}`);
    }
    for (const table of new Set(missing.map(([name]) => name))) fill(table);
  });
  for (const [table, shape] of tables) addIndexes(db, table, shape);
  db.exec(KEEP_HISTORY);
}

function inTransaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    // On a full disk SQLite has already undone it.
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

/** Gives rows from an older version what their module says belongs in the new fields. */
function fillRows(
  db: DatabaseSync,
  storage: Storage,
  modules: readonly AnyModule[],
  table: string,
): void {
  for (const { schema, fills = {} } of modules) {
    for (const [name, fill] of Object.entries(fills as Record<string, FillRow>)) {
      if (`${schema.id}_${name}` !== table) continue;
      const companies = db.prepare(`SELECT DISTINCT companyId FROM ${quote(table)}`).all();
      for (const companyId of companies.map((row) => String(row.companyId))) {
        const [company] = storage.list(companyId, "base_company") as unknown[] as Company[];
        if (!company) continue;
        const saved = storage.find(companyId, "base_modules", schema.id)?.settings as object;
        const settings = { ...initialValues(schema.settings), ...saved };
        for (const row of storage.list(companyId, table)) {
          const filled = fill(row, company, settings, (id) => {
            const customer = storage.find(companyId, "base_customers", id);
            if (!customer) throw new Error("The customer for an old quote is missing.");
            return customer as unknown as Customer;
          });
          if (!filled) continue;
          storage.replace(companyId, table, { ...row, ...filled.values } as Row);
          const now = new Date().toISOString();
          const line = { ref: `${schema.id}/${row.id}`, text: filled.history };
          const by = { personId: "", personName: "Update" };
          const stamps = { id: randomId(), version: 1, createdAt: now, updatedAt: now };
          storage.add(companyId, "base_history", { ...line, ...by, ...stamps });
        }
      }
    }
  }
}

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file, { timeout: 5000 });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  return db;
}

export function createSqliteStorage(
  db: DatabaseSync,
  modules: readonly AnyModule[],
  beforeChange: () => void = () => {},
): Storage {
  const tables = tablesOf(modules);
  /** Only names from the schemas ever reach the SQL text. Values are always passed separately. */
  const shapeOf = (table: string): Shape => {
    const shape = tables.get(table);
    if (!shape) throw new Error(`There is no table "${table}"`);
    return shape;
  };
  const columnsOf = (table: string) => [...STAMP_COLUMNS, ...Object.keys(shapeOf(table))];

  const statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
  const prepare = (sql: string) => {
    const statement = statements.get(sql) ?? db.prepare(sql);
    statements.set(sql, statement);
    return statement;
  };

  function readRow(table: string, columns: Record<string, unknown>): Row {
    const row: Record<string, unknown> = {};
    for (const name of STAMP_COLUMNS) row[name] = columns[name];
    for (const [name, field] of Object.entries(shapeOf(table))) {
      row[name] = fromColumn(field, columns[name]);
    }
    return row as Row;
  }

  const valuesOf = (table: string, row: Row) =>
    columnsOf(table).map((name) => toColumn(shapeOf(table)[name], row[name]));

  const storage: Storage = {
    find(companyId, table, id) {
      shapeOf(table);
      const sql = `SELECT * FROM ${quote(table)} WHERE companyId = ? AND id = ?`;
      const found = prepare(sql).get(companyId, id);
      return found && readRow(table, found);
    },

    list(companyId, table, where = {}) {
      const known = columnsOf(table);
      const names = Object.keys(where);
      const unknown = names.find((name) => !known.includes(name));
      if (unknown) throw new Error(`${table} has no field "${unknown}"`);
      const conditions = names.map((name) => ` AND ${quote(name)} IS ?`).join("");
      const sql = `SELECT * FROM ${quote(table)} WHERE companyId = ?${conditions} ORDER BY position`;
      const values = names.map((name) => toColumn(shapeOf(table)[name], where[name]));
      return prepare(sql)
        .all(companyId, ...values)
        .map((row) => readRow(table, row));
    },

    add(companyId, table, row) {
      const names = columnsOf(table);
      const marks = names.map(() => ", ?").join("");
      const sql = `INSERT INTO ${quote(table)} (companyId, ${names.map(quote).join(", ")}) VALUES (?${marks})`;
      prepare(sql).run(companyId, ...valuesOf(table, row));
    },

    replace(companyId, table, row) {
      const names = columnsOf(table);
      const changes = names.map((name) => `${quote(name)} = ?`).join(", ");
      const sql = `UPDATE ${quote(table)} SET ${changes} WHERE companyId = ? AND id = ?`;
      const result = prepare(sql).run(...valuesOf(table, row), companyId, row.id);
      if (result.changes !== 1) throw new Error(`${table} has no row "${row.id}"`);
    },

    remove(companyId, table, id) {
      shapeOf(table);
      prepare(`DELETE FROM ${quote(table)} WHERE companyId = ? AND id = ?`).run(companyId, id);
    },

    transaction: (work) => inTransaction(db, work),
  };
  matchTables(db, tables, beforeChange, (table) => fillRows(db, storage, modules, table));
  return storage;
}
