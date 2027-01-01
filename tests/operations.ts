/* Walks through every query and action of every module, for the tests that cover them all. */
import type { Field, Shape } from "../src/core/fields.ts";
import { Refusal } from "../src/core/refusal.ts";
import type { MemoryDump } from "../src/core/storage.ts";
import { allModules } from "./support.ts";

export interface AnOperation {
  moduleId: string;
  name: string;
  isAction: boolean;
  permission: { roles: readonly string[] };
  seePermission: { roles: readonly string[] };
  input: Shape;
  ownMoney: boolean;
}

export const operations: AnOperation[] = allModules.flatMap(({ schema, queries, actions }) => {
  const describe = (isAction: boolean) => (entry: [string, (typeof queries)[string]]) => {
    const [name, operation] = entry;
    return {
      moduleId: schema.id as string,
      name,
      isAction,
      permission: schema.permissions[operation.permission],
      seePermission: schema.permissions.see,
      input: operation.input,
      ownMoney: operation.ownMoney === true,
    };
  };
  return [
    ...Object.entries(queries).map(describe(false)),
    ...Object.entries(actions).map(describe(true)),
  ];
});

const EXAMPLES: Partial<Record<Field["kind"], unknown>> = {
  email: "someone@example.com",
  day: "2026-03-10",
  time: "09:00",
  color: "#336699",
  flag: true,
  picture: "",
};

function example(field: Field, id: string): unknown {
  if (field.kind === "id" || field.kind === "ref") return id;
  if (field.kind === "list") return [exampleInput(field.item ?? {}, id)];
  if (field.kind === "text" || field.kind === "longText") return "x";
  return EXAMPLES[field.kind] ?? (field.initial || field.min || 1);
}

/** Input that passes the field checks, with the same id wherever a record is named. */
export function exampleInput(shape: Shape, id: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(shape).map(([name, field]) => [name, example(field, id)]),
  );
}

export const namesRecord = (shape: Shape): boolean =>
  Object.values(shape).some(({ kind }) => kind === "id" || kind === "ref");

/** Ids of the rows of a module's tables, or of all tables. "perTable" keeps the first few of each. */
export function idsIn(dump: MemoryDump, prefix = "", perTable = Number.POSITIVE_INFINITY) {
  const tables = Object.entries(dump).filter(([key]) => key.split("/")[1]?.startsWith(prefix));
  return [...new Set(tables.flatMap(([, rows]) => rows.slice(0, perTable).map(({ id }) => id)))];
}

/** Runs the work. Gives the result, or the refusal. A bug still throws. */
export function attempt(work: () => unknown): { result: unknown } | { refusal: Refusal } {
  try {
    return { result: work() };
  } catch (error) {
    if (error instanceof Refusal) return { refusal: error };
    throw error;
  }
}
