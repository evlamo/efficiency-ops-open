/* One real save per action. Each starts from the same copy of the sample company. */
import { createEngine } from "../src/core/engine.ts";
import { createMemoryStorage } from "../src/core/storage.ts";
import { allModules, sampleAt } from "./support.ts";

const now = new Date("2026-03-10T14:00Z");
const { storage, owner } = sampleAt(now);
const original = storage.dump();
const at = (id: string, version = 1) => ({ id, version });
const reason = "Wrong date";
const day = "2026-03-10";
const jobId = "novak-breaker";
const customerId = "novak";
const job = { title: "Pump", billing: "actual", customerId };
const deal = { title: "Light", customerId, ownerId: owner.personId };
const person = { name: "Pine", email: "pine@example.com", role: "field" };
const visit = { day, personId: "theo", start: "17:00", end: "19:00" };
const entry = at("hours-mill-2");
const hours = { jobId, day, hours: 200 };
const cost = at("cost-parking");
const request = at("cable-tester");
const draft = at("harbor-exit-signs-bill", 2);
const sent = at("harbor-callout-bill", 3);
const lines = [{ description: "Hose", quantity: 100, unitCents: 12500, taxable: false }];
const part = {
  name: "Hose",
  unit: "each",
  warnAt: 100,
  orderSize: 1000,
  costCents: 400,
  priceCents: 600,
};
const partId = "part-conduit";
const contract = {
  name: "Van",
  kind: "software",
  termMonths: 12,
  costCents: 10000,
  renewsOn: "2026-05-05",
  noticeDays: 10,
  howToCancel: "Call",
};
const row = (table: string, match: (r: Record<string, unknown>) => boolean) =>
  storage.list("sample", table).find(match)?.id ?? "";
const use = at(row("inventory_moves", (r) => r.jobId === jobId && r.kind === "used"));
const samples: Record<string, object> = {
  "base.saveCompany": { ...storage.find("sample", "base_company", "company"), name: "Elm" },
  "base.setModule": { id: "time", on: false },
  "base.saveModuleSettings": {
    ...at("time", 2),
    values: { hourlyRateCents: 9700, taxHours: false },
  },
  "base.addPerson": person,
  "base.editPerson": { ...at("cal"), ...person, active: true },
  "base.noteSignInLink": { id: "theo" },
  "base.addCustomer": { name: "Elm" },
  "base.editCustomer": { ...at(customerId), name: "Ash" },
  "base.addJob": job,
  "base.editJob": { ...at(jobId), ...job },
  "base.setJobState": { ...at(jobId), state: "done" },
  "base.saveCosts": { version: 1, rows: [{ kind: "Hosting", yearlyCents: 12000 }] },
  "pipeline.addDeal": deal,
  "pipeline.editDeal": { ...at("library-doors"), ...deal },
  "pipeline.saveQuote": { ...at("library-doors"), lines, billing: "fixed", discountPercent: 0 },
  "pipeline.askForDiscount": { ...at("library-doors", 2), reason },
  "pipeline.sendQuote": at("willow-lighting", 2),
  "pipeline.winDeal": at("library-panel", 3),
  "pipeline.loseDeal": { ...at("library-doors"), reason },
  "pipeline.reopenDeal": { ...at("novak-fan", 4), reason },
  "scheduling.book": { ...visit, jobId },
  "scheduling.move": { ...at("visit-novak-3"), ...visit },
  "scheduling.cancel": { ...at("visit-novak-3"), reason },
  "scheduling.finish": at("visit-novak-3"),
  "scheduling.reopen": { ...at("visit-novak-1", 2), reason },
  "time.log": hours,
  "time.edit": { ...entry, ...hours },
  "time.remove": entry,
  "time.approve": { entries: [{ ...entry, charge: true }], rateCents: 9500 },
  "time.sendBack": { ...entry, reason },
  "time.reopen": { ...at("hours-novak-1", 2), reason },
  "expenses.add": { title: "Parking", day, amountCents: 3984, paidWith: "own", charge: false },
  "expenses.decide": { ...at("cost-drill"), approve: true },
  "expenses.cancel": { ...cost, reason },
  "expenses.setCharge": { ...cost, jobId, charge: false },
  "expenses.payBack": { costs: [cost] },
  "expenses.undoPayBack": { ...at("cost-fuel", 2), reason },
  "approvals.ask": { title: "Pump", amountCents: 12500, reason },
  "approvals.decide": { ...request, approve: true },
  "approvals.withdraw": request,
  "invoices.addInvoice": { customerId, work: [] },
  "invoices.addWork": { work: [{ ref: "time/hours-novak-1", shownCents: 71250 }] },
  "invoices.saveDraft": { ...draft, lines, dueDays: 14 },
  "invoices.deleteDraft": draft,
  "invoices.sendInvoice": { ...draft, totalCents: 45901 },
  "invoices.recordPayment": { ...sent, amountCents: 2942, method: "check", paidOn: day },
  "invoices.undoPayment": {
    ...at(
      row("invoices_payments", (r) => r.invoiceId === "brightside-service-bill"),
      4,
    ),
    reason,
  },
  "invoices.voidInvoice": { ...sent, reason },
  "inventory.addPart": { ...part, onHand: 1000 },
  "inventory.editPart": { ...at(partId), ...part, active: true },
  "inventory.use": { jobId, parts: [{ partId, quantity: 300 }], charge: true },
  "inventory.undoUse": { ...use, reason },
  "inventory.setCharge": { ...use, charge: false },
  "inventory.count": { partId, counted: 700, seen: 800, reason },
  "inventory.order": { partId, quantity: 1200, unitCents: 300 },
  "inventory.receive": { ...at("order-filter", 2), quantity: 2400 },
  "inventory.cancelOrder": { ...at("order-filter", 2), reason },
  "renewals.add": contract,
  "renewals.edit": { ...at("renew-books"), ...contract },
  "renewals.keep": { ...at("renew-books"), costCents: 57000 },
  "renewals.cancel": { ...at("renew-books"), endsOn: day, reason },
  "renewals.undoCancel": { ...at("renew-phones", 2), reason },
};
export function example(operation: string) {
  const copy = createMemoryStorage(structuredClone(original));
  const engine = createEngine({ storage: copy, modules: allModules, clock: () => now });
  const run = (m: string, n: string, i: object) =>
    engine.run(owner, m, n, i, undefined, owner.personId, "USD") as { id: string; review: string };
  const input = samples[operation];
  if (!input) throw new Error(`Add an example of ${operation}`);
  let values: object = input;
  if (operation === "pipeline.askForDiscount")
    run("pipeline", "saveQuote", { ...samples["pipeline.saveQuote"], discountPercent: 2000 });
  if (operation === "invoices.addWork")
    values = { ...input, ...at(run("invoices", "addInvoice", { customerId, work: [] }).id) };
  if (operation === "invoices.sendInvoice")
    values = { ...input, review: run("invoices", "invoice", draft).review };
  if (operation === "pipeline.sendQuote")
    values = { ...input, review: run("pipeline", "deal", input).review };
  if (operation === "inventory.cancelOrder" || operation === "inventory.receive")
    run("approvals", "decide", {
      ...at(row("approvals_requests", (r) => r.about === "inventory/order-filter")),
      approve: true,
    });
  if (operation === "expenses.decide") run("base", "setModule", { id: "approvals", on: false });
  const personId =
    operation === "approvals.withdraw"
      ? "theo"
      : operation === "pipeline.askForDiscount"
        ? "dana"
        : owner.personId;
  return { engine, storage: copy, who: { ...owner, personId }, input: values };
}
