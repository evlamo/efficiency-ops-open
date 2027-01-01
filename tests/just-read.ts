/*
 * Fills in what the person had on screen, for tests that are about another rule. It is what a page
 * would send that was read just before the button was pressed. Tests about older pages send their
 * own version, which is never replaced: see seen.test.ts and together.test.ts.
 */
import type { Engine, Who } from "../src/core/engine.ts";
import type { Storage } from "../src/core/storage.ts";

/** The actions that take a version, and the table of the record it belongs to. */
const TABLES: Readonly<Record<string, string>> = {
  "base.setJobState": "base_jobs",
  "base.saveModuleSettings": "base_modules",
  "approvals.decide": "approvals_requests",
  "approvals.withdraw": "approvals_requests",
  "expenses.decide": "expenses_costs",
  "expenses.cancel": "expenses_costs",
  "expenses.undoPayBack": "expenses_costs",
  "inventory.undoUse": "inventory_moves",
  "inventory.receive": "inventory_orders",
  "inventory.cancelOrder": "inventory_orders",
  "invoices.deleteDraft": "invoices_invoices",
  "invoices.sendInvoice": "invoices_invoices",
  "invoices.recordPayment": "invoices_invoices",
  "invoices.undoPayment": "invoices_payments",
  "invoices.voidInvoice": "invoices_invoices",
  "pipeline.askForDiscount": "pipeline_deals",
  "pipeline.loseDeal": "pipeline_deals",
  "pipeline.reopenDeal": "pipeline_deals",
};

interface Company {
  engine: Engine;
  storage: Storage;
  /** Someone who may read what is missing. */
  owner: Who;
}

export function justRead({ engine, storage, owner }: Company, operation: string, input: object) {
  const id = "id" in input ? String(input.id) : "";
  const find = (table: string, rowId: string) => storage.find(owner.companyId, table, rowId);

  if (
    (operation === "invoices.addInvoice" || operation === "invoices.addWork") &&
    "work" in input &&
    Array.isArray(input.work) &&
    input.work.length
  ) {
    const customerId =
      "customerId" in input ? input.customerId : find("invoices_invoices", id)?.customerId;
    if (typeof customerId === "string" && find("base_customers", customerId)) {
      const { work } = engine.run(owner, "invoices", "work", { customerId }) as {
        work: { ref: string; cents: number }[];
      };
      return {
        ...input,
        work: input.work.map((item) => ({
          shownCents: work.find(({ ref }) => ref === item.ref)?.cents ?? 0,
          ...item,
        })),
      };
    }
  }
  if (operation === "time.approve") {
    const time = find("base_modules", "time")?.settings as { hourlyRateCents?: number } | undefined;
    return { rateCents: time?.hourlyRateCents ?? 0, ...input };
  }
  if (operation === "pipeline.sendQuote") {
    const { review } = engine.run(owner, "pipeline", "deal", { id }) as { review: string };
    return { review, ...input };
  }
  const table = TABLES[operation];
  if (!table) return input;
  let record = find(table, id);
  // A payment never changes. The page it is undone on is that of its invoice.
  if (operation === "invoices.undoPayment" && record) {
    record = find("invoices_invoices", String(record.invoiceId));
  }
  const seen = { version: record?.version ?? 1 };
  if (operation !== "invoices.sendInvoice" || !record) return { ...seen, ...input };
  const found = engine.run(owner, "invoices", "invoice", { id });
  const { totalCents } = (found as { invoice: { balance: { totalCents: number } } }).invoice
    .balance;
  return { ...seen, totalCents, review: (found as { review: string }).review, ...input };
}
