/* What the tests of this folder share: a company, short ways to act in it, and a stand-in for Invoices. */
import assert from "node:assert/strict";
import { allModules, type TestCompany, testCompany } from "../../../tests/support.ts";
import { type AnyModule, defineModule, defineSchema } from "../../core/contract.ts";
import { id } from "../../core/fields.ts";
import { Refusal, type RefusalKind } from "../../core/refusal.ts";
import type { Role } from "../../core/roles.ts";
import { createMemoryStorage } from "../../core/storage.ts";
import type { Cost } from "./schema.ts";

const invoices = defineSchema({
  id: "invoices",
  name: "Invoices",
  summary: "Stands in for the real one.",
  order: 60,
  uses: [],
  permissions: { see: { label: "Bill work", roles: ["owner", "manager"] } },
  settings: {},
  tables: {},
});

const invoicesModule: AnyModule = defineModule({
  schema: invoices,
  queries: {
    offered: invoices.query({
      permission: "see",
      input: { customerId: id("Customer") },
      run: (ctx, { customerId }) => ctx.collect.billable(customerId).flatMap(({ value }) => value),
    }),
  },
  actions: {
    take: invoices.action({
      permission: "see",
      input: { ref: id("Work") },
      run(ctx, { ref }) {
        ctx.claims.take(ref, "invoices/draft");
        ctx.history("invoices/draft", "Took in work");
      },
    }),
    release: invoices.action({
      permission: "see",
      input: {},
      run(ctx) {
        ctx.claims.release("invoices/draft");
        ctx.history("invoices/draft", "Let go of work");
      },
    }),
  },
  lists: {
    describe: () => ({ ref: "invoices/draft", title: "Draft", state: "Draft", tone: "neutral" }),
  },
});

const modules = [...allModules.filter(({ schema }) => schema.id !== "invoices"), invoicesModule];

export type Company = TestCompany & { dump(): string };

export function openCompany(on?: readonly string[]): Company {
  const storage = createMemoryStorage();
  const company = testCompany({ storage, modules, on });
  // Reading a table for the first time makes an empty one, which is not a change.
  const filled = () => Object.entries(storage.dump()).filter(([, rows]) => rows.length > 0);
  return { ...company, dump: () => JSON.stringify(filled()) };
}

export function turn(company: Company, moduleId: string, on: boolean): void {
  company.as("owner", "base.setModule", { id: moduleId, on });
}

/** Without access, the manager leaves the owner alone in the office. */
export function letManagerIn(company: Company, active: boolean): void {
  const people: { role: Role; version: number }[] = company.as("owner", "base.people");
  const manager = people.find(({ role }) => role === "manager");
  company.as("owner", "base.editPerson", { ...manager, active });
}

export function addJob(company: Company, billing: "actual" | "fixed" = "actual"): string {
  const input = { title: "Fix the lights", customerId: company.customerId, billing, notes: "" };
  const { id: jobId }: { id: string } = company.as("owner", "base.addJob", input);
  return jobId;
}

export const costInput = {
  title: "Lift rental",
  paidTo: "Tool shop",
  day: "2026-03-10",
  amountCents: 20_00,
  paidWith: "own",
  jobId: null,
  charge: false,
  receipt: "",
};

export function addCost(company: Company, role: Role, changes: object = {}): string {
  const { id: costId }: { id: string } = company.as(role, "expenses.add", {
    ...costInput,
    ...changes,
  });
  return costId;
}

interface CostPage {
  cost: Cost & { hasReceipt: boolean; decidedByName: string; isBilled: boolean };
  receipt: string;
  requestIn: boolean;
  whyNotDecide: string | null;
  whyNotCancel: string | null;
  whyNotUndoPayBack: string | null;
  isAlone: boolean;
  invoice: { title: string } | null;
}

export const read = (company: Company, costId: string, role: Role = "owner"): CostPage =>
  company.as(role, "expenses.cost", { id: costId });

export function historyOf(company: Company, costId: string): string[] {
  const lines: { text: string }[] = company.as("owner", "base.history", {
    ref: `expenses/${costId}`,
  });
  return lines.map(({ text }) => text).reverse();
}

interface Request {
  id: string;
  about: string;
  state: string;
  title: string;
  kind: string;
  amountCents: number;
  reason: string;
}

export const requests = (company: Company): Request[] => company.as("owner", "approvals.requests");

export const requestFor = (company: Company, costId: string): Request | undefined =>
  requests(company).find(({ about }) => about === `expenses/${costId}`);

export function answerRequest(company: Company, role: Role, costId: string, answer: object): void {
  company.as(role, "approvals.decide", { id: requestFor(company, costId)?.id, ...answer });
}

interface Offered {
  ref: string;
  description: string;
  quantity: number;
  unitCents: number;
  taxable: boolean;
  jobId: string;
}

export const offered = (company: Company, customerId = company.customerId): Offered[] =>
  company.as("owner", "invoices.offered", { customerId });

/** Runs something that must be turned down in these words, and checks that nothing was saved. */
export function assertRefused(
  company: Company,
  run: () => unknown,
  expected: { kind: RefusalKind; message?: string; fields?: Record<string, string> },
): void {
  const before = company.dump();
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.kind, expected.kind);
    assert.equal(error.message, expected.message ?? "Some fields need another look.");
    if (expected.fields) assert.deepEqual(error.fields, expected.fields);
    return true;
  });
  assert.ok(company.dump() === before, "a refusal saved something");
}
