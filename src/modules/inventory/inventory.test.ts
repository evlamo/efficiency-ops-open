import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  allModules,
  BY_ME,
  changedMeanwhile,
  NOT_HERE,
  sampleAt,
  storages,
  testCompany,
} from "../../../tests/support.ts";
import { type AnyModule, defineModule, defineSchema } from "../../core/contract.ts";
import { id } from "../../core/fields.ts";
import type { BillableLine, RecordSummary } from "../../core/links.ts";
import { Refusal, type RefusalKind } from "../../core/refusal.ts";
import type { Role } from "../../core/roles.ts";
import { createMemoryStorage } from "../../core/storage.ts";
import type { Move, Order, Part } from "./schema.ts";

/** Stands in for Invoices: reads what can be billed, and holds or frees it. */
const billing = defineSchema({
  id: "billing",
  name: "Billing",
  summary: "Stands in for Invoices in these tests.",
  order: 99,
  uses: [],
  permissions: { see: { label: "Bill work", roles: ["owner", "manager"] } },
  settings: {},
  tables: {},
});

const billingModule: AnyModule = defineModule({
  schema: billing,
  queries: {
    work: billing.query({
      permission: "see",
      input: { customerId: id("Customer") },
      run: (ctx, { customerId }) =>
        ctx.collect
          .billable(customerId)
          .flatMap(({ moduleId, value }) => (moduleId === "inventory" ? value : [])),
    }),
  },
  actions: {
    claim: billing.action({
      permission: "see",
      input: { ref: id("Work") },
      run: (ctx, { ref }) => ctx.claims.take(ref, "billing/one"),
    }),
    release: billing.action({
      permission: "see",
      input: {},
      run: (ctx) => ctx.claims.release("billing/one"),
    }),
    /** Sends a yes the way Approvals does, about any record. */
    sayYes: billing.action({
      permission: "see",
      input: { ref: id("Record") },
      run: (ctx, { ref }) =>
        ctx.emit("approval.decided", { ref, approved: true, reason: "", decidedBy: ctx.person.id }),
    }),
  },
});

const PART = {
  name: "20 amp breaker",
  code: "B-20",
  unit: "each",
  warnAt: 5_00,
  orderSize: 20_00,
  costCents: 9_80,
  priceCents: 18_50,
  taxable: true,
};

type PartView = Pick<Part, "id" | "name" | "unit" | "warnAt" | "active"> & {
  onHand: number;
  low: boolean;
  onOrder: boolean;
};
interface PartRecord {
  part: PartView;
  moves: (Pick<Move, "id" | "kind" | "change" | "undone"> & { personName: string })[];
  office: (Pick<Part, "version" | "priceCents"> & Record<string, unknown>) | null;
}
interface UseRecord {
  whyNotUndo: string | null;
  office: {
    version: number;
    totalCents: number;
    invoiceRef: string | null;
    coveredByQuote: boolean;
  } | null;
}
type OrderView = Order & { note: string; totalCents: number; decidedByName: string };

/** A company with one job, and shortcuts for what these tests do again and again. */
function shop(options: { on?: string[]; storage?: ReturnType<typeof createMemoryStorage> } = {}) {
  const { storage = createMemoryStorage(), on } = options;
  const modules = [...allModules, billingModule];
  const company = testCompany({ modules, storage, ...(on && { on }) });
  const { as, customerId } = company;

  const addJob = (values: object = {}): string => {
    const input = { title: "Fix the panel", customerId, billing: "actual", notes: "", ...values };
    const job: { id: string } = as("manager", "base.addJob", input);
    return job.id;
  };
  const addPart = (values: object = {}): string => {
    const input = { ...PART, onHand: 6_00, ...values };
    const part: { id: string } = as("manager", "inventory.addPart", input);
    return part.id;
  };
  const jobId = addJob();
  /** Every saved row. Reading a table for the first time makes an empty one, which does not count. */
  const saved = () =>
    structuredClone(Object.entries(storage.dump()).filter(([, rows]) => rows.length > 0));

  const readPart = (partId: string, role: Role = "manager"): PartRecord =>
    as(role, "inventory.record", { id: partId });
  const readUse = (useId: string, role: Role = "manager"): UseRecord =>
    as(role, "inventory.record", { id: useId });
  const readOrder = (orderId: string): OrderView => {
    const record: { order: OrderView } = as("manager", "inventory.record", { id: orderId });
    return record.order;
  };

  return {
    ...company,
    jobId,
    addJob,
    addPart,
    readPart,
    readUse,
    readOrder,
    onHand: (partId: string) => readPart(partId).part.onHand,
    /** Takes parts for the job and gives the id of the use. */
    take(partId: string, quantity: number, role: Role = "field", values: object = {}): string {
      const parts = [{ partId, quantity }];
      as(role, "inventory.use", { jobId, parts, charge: true, ...values });
      return readPart(partId).moves[0]?.id ?? "none";
    },
    order(partId: string, quantity = 20_00): string {
      const input = { partId, quantity, unitCents: 9_80 };
      const order: { id: string } = as("manager", "inventory.order", input);
      return order.id;
    },
    edit(partId: string, values: object): void {
      const { version = 0 } = readPart(partId).office ?? {};
      as("manager", "inventory.editPart", {
        ...PART,
        active: true,
        id: partId,
        version,
        ...values,
      });
    },
    decide(approve: boolean, answer = "", role: Role = "owner"): void {
      const requests: { id: string; state: string }[] = as("owner", "approvals.requests");
      const requestId = requests.find(({ state }) => state === "waiting")?.id ?? "none";
      as(role, "approvals.decide", { id: requestId, approve, answer });
    },
    waitingRequests(): number {
      const requests: { state: string }[] = as("owner", "approvals.requests");
      return requests.filter(({ state }) => state === "waiting").length;
    },
    turn: (moduleId: string, on: boolean) => as("owner", "base.setModule", { id: moduleId, on }),
    billable: (): BillableLine[] => as("manager", "billing.work", { customerId }),
    history(ref: string, role: Role = "manager"): string[] {
      const lines: { text: string }[] = as(role, "base.history", { ref });
      return lines.map(({ text }) => text);
    },
    /** Checks the exact refusal, and that nothing at all was saved. */
    refused(
      role: Role,
      operation: string,
      input: object,
      kind: RefusalKind,
      message: string,
      fields: Record<string, string> = {},
    ): void {
      const before = saved();
      assert.throws(
        () => as(role, `inventory.${operation}`, input),
        (error: unknown) => {
          assert.ok(error instanceof Refusal, String(error));
          assert.deepEqual([error.kind, error.message, error.fields], [kind, message, fields]);
          return true;
        },
      );
      assert.deepEqual(saved(), before);
    },
  };
}

const CHECK_FIELDS = "Some fields need another look.";
const BILLED = "This is on an invoice, so it cannot change. Void or delete that invoice first.";

describe("using parts", () => {
  test("can take the last one, and not a hundredth more", () => {
    const s = shop();
    const partId = s.addPart();
    const tooMany = (quantity: number, message: string) =>
      s.refused(
        "field",
        "use",
        { jobId: s.jobId, parts: [{ partId, quantity }], charge: true },
        "conflict",
        message,
      );
    tooMany(6_01, "20 amp breaker: only 6 left. Use fewer, or ask the office to count again.");
    s.take(partId, 6_00);
    assert.equal(s.onHand(partId), 0);
    tooMany(1, "20 amp breaker: only 0 left. Use fewer, or ask the office to count again.");
  });

  test("adds up the same part on two lines", () => {
    const s = shop();
    const partId = s.addPart();
    const line = (quantity: number) => ({ partId, quantity });
    const input = { jobId: s.jobId, charge: true };
    s.refused(
      "field",
      "use",
      { ...input, parts: [line(4_00), line(3_00)] },
      "conflict",
      "20 amp breaker: only 6 left. Use fewer, or ask the office to count again.",
    );
    s.as("field", "inventory.use", { ...input, parts: [line(4_00), line(2_00)] });
    assert.equal(s.onHand(partId), 0);
    assert.equal(s.billable().length, 1);
  });

  test("takes all parts or none", () => {
    const s = shop();
    const plenty = s.addPart({ name: "Outlet" });
    const partId = s.addPart();
    const parts = [
      { partId: plenty, quantity: 1_00 },
      { partId, quantity: 7_00 },
    ];
    s.refused(
      "field",
      "use",
      { jobId: s.jobId, parts, charge: true },
      "conflict",
      "20 amp breaker: only 6 left. Use fewer, or ask the office to count again.",
    );
    assert.equal(s.onHand(plenty), 6_00);
  });

  for (const [name, open] of Object.entries(storages)) {
    test(`gives the last ones to whoever asks first, in ${name} storage`, () => {
      const { as, customerId } = testCompany({ storage: open() });
      const job: { id: string } = as("owner", "base.addJob", {
        title: "Fix the panel",
        customerId,
        billing: "actual",
        notes: "",
      });
      const part: { id: string } = as("owner", "inventory.addPart", { ...PART, onHand: 2_00 });
      const parts = [{ partId: part.id, quantity: 2_00 }];
      const input = { jobId: job.id, parts, charge: true };
      as("field", "inventory.use", input);
      assert.throws(() => as("manager", "inventory.use", input), /20 amp breaker: only 0 left/);
      const record: PartRecord = as("owner", "inventory.record", { id: part.id });
      assert.deepEqual([record.part.onHand, record.moves.length], [0, 2]);
    });
  }

  test("counts a request that is sent twice once", () => {
    const s = shop();
    const partId = s.addPart();
    const input = { jobId: s.jobId, parts: [{ partId, quantity: 1_00 }], charge: true };
    s.as("field", "inventory.use", input, "same-tap");
    s.as("field", "inventory.use", input, "same-tap");
    assert.equal(s.onHand(partId), 5_00);
  });

  test("is refused on a cancelled job and for a part that is not in use", () => {
    const s = shop();
    const partId = s.addPart();
    const input = { jobId: s.jobId, parts: [{ partId, quantity: 1_00 }], charge: true };
    s.edit(partId, { active: false });
    const notInUse = "This part is no longer in use. Pick another.";
    s.refused("field", "use", input, "conflict", notInUse);
    const order = { partId, quantity: 1_00, unitCents: 0 };
    s.refused("manager", "order", order, "conflict", notInUse);
    s.edit(partId, { active: true });
    s.as("manager", "base.setJobState", { id: s.jobId, state: "cancelled" });
    const cancelled = "This job was canceled, so you cannot use parts on it.";
    s.refused("field", "use", input, "conflict", cancelled);
  });

  test("lets only the office leave the customer uncharged", () => {
    const s = shop();
    const partId = s.addPart();
    const input = { jobId: s.jobId, parts: [{ partId, quantity: 1_00 }], charge: false };
    s.refused("field", "use", input, "forbidden", "The office decides what is charged.");
    s.as("manager", "inventory.use", input);
    assert.deepEqual(s.billable(), []);
  });

  test("tells the part and the job, without prices", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 3_00);
    s.as("field", "inventory.undoUse", { id: useId, reason: "Wrong size" });
    const expected = ["Put back 3 x 20 amp breaker: Wrong size", "Used 3 x 20 amp breaker"];
    assert.deepEqual(s.history(`inventory/${partId}`, "field").slice(0, 2), expected);
    assert.deepEqual(s.history(`jobs/${s.jobId}`, "field").slice(0, 2), expected);
  });
});

describe("undoing a use", () => {
  test("gives the count back once", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 4_00);
    const undo = { id: useId, reason: "Not needed" };
    s.as("field", "inventory.undoUse", undo);
    assert.equal(s.onHand(partId), 6_00);
    assert.deepEqual(s.billable(), []);
    const nothing = "There is nothing to undo here.";
    s.refused("field", "undoUse", undo, "conflict", nothing);
    const counted = s.readPart(partId).moves.find(({ kind }) => kind === "counted")?.id;
    s.refused("manager", "undoUse", { ...undo, id: counted }, "conflict", nothing);
  });

  test("is for the office when it is someone else's or from another day", () => {
    const s = shop();
    const partId = s.addPart();
    const theirs = s.take(partId, 1_00, "manager");
    const own = s.take(partId, 1_00);
    const askOffice = "Ask the office to undo this.";
    const undo = (useId: string) => ({ id: useId, reason: "Not needed" });
    assert.equal(s.readUse(own, "field").whyNotUndo, null);
    assert.equal(s.readUse(theirs, "field").whyNotUndo, askOffice);
    s.refused("field", "undoUse", undo(theirs), "forbidden", askOffice);
    s.wait(1);
    s.refused("field", "undoUse", undo(own), "forbidden", askOffice);
    s.as("manager", "inventory.undoUse", undo(own));
    s.as("manager", "inventory.undoUse", undo(theirs));
    assert.equal(s.onHand(partId), 6_00);
  });

  test("is refused while an invoice holds it, and works after", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 1_00);
    s.as("manager", "billing.claim", { ref: `inventory/${useId}` });
    const version = s.readUse(useId).office?.version;
    assert.equal(s.readUse(useId).office?.invoiceRef, "billing/one");
    const undo = { id: useId, reason: "Not needed" };
    s.refused("field", "undoUse", undo, "conflict", BILLED);
    s.refused("owner", "undoUse", undo, "conflict", BILLED);
    s.refused("owner", "setCharge", { id: useId, version, charge: false }, "conflict", BILLED);
    s.as("manager", "billing.release");
    s.as("field", "inventory.undoUse", undo);
    assert.equal(s.onHand(partId), 6_00);
  });
});

describe("billing parts", () => {
  test("offers a use once, with the price from the day it was used", () => {
    const s = shop();
    const partId = s.addPart({ name: "12-2 cable", unit: "ft", onHand: 100_00, priceCents: 1_15 });
    const useId = s.take(partId, 40_00);
    s.edit(partId, { name: "12-2 cable", unit: "ft", priceCents: 9_99, taxable: false });
    const line: BillableLine = {
      ref: `inventory/${useId}`,
      jobId: s.jobId,
      description: "12-2 cable, feet",
      quantity: 40_00,
      unitCents: 1_15,
      taxable: true,
      coveredByQuote: false,
    };
    assert.deepEqual(s.billable(), [line]);
    s.as("manager", "billing.claim", { ref: line.ref });
    assert.deepEqual(s.billable(), []);
    s.as("manager", "billing.release");
    assert.deepEqual(s.billable(), [line]);
  });

  test("leaves out fixed-price jobs, free parts, uncharged ones and other customers", () => {
    const s = shop();
    const partId = s.addPart();
    s.take(partId, 1_00, "field", { jobId: s.addJob({ billing: "fixed" }) });
    const other: { id: string } = s.as("owner", "base.addCustomer", { name: "Second Customer" });
    s.take(partId, 1_00, "field", { jobId: s.addJob({ customerId: other.id }) });
    s.take(s.addPart({ priceCents: 0 }), 1_00);
    const useId = s.take(partId, 1_00);
    assert.deepEqual(
      s.billable().map(({ ref }) => ref),
      [`inventory/${useId}`],
    );
    const setCharge = (charge: boolean) => {
      const version = s.readUse(useId).office?.version;
      s.as("manager", "inventory.setCharge", { id: useId, version, charge });
    };
    setCharge(false);
    assert.deepEqual(s.billable(), []);
    assert.equal(s.readUse(useId).office?.totalCents, 0);
    setCharge(true);
    assert.equal(s.billable().length, 1);
    assert.deepEqual(s.history(`jobs/${s.jobId}`).slice(0, 2), [
      "The customer pays for 1 x 20 amp breaker",
      "The customer does not pay for 1 x 20 amp breaker",
    ]);
  });

  test("bills parts on top of a fixed price only when the office says so", () => {
    const s = shop();
    const partId = s.addPart();
    const jobId = s.addJob({ billing: "fixed" });
    const offered = () => s.billable().map(({ ref }) => ref);
    const setCharge = (useId: string, charge: boolean) => {
      const version = s.readUse(useId).office?.version;
      s.as("manager", "inventory.setCharge", { id: useId, version, charge });
    };
    const byField = s.take(partId, 1_00, "field", { jobId });
    s.take(partId, 1_00, "manager", { jobId, charge: false });
    assert.deepEqual(offered(), []);

    const extra = s.take(partId, 1_00, "manager", { jobId });
    assert.deepEqual(offered(), [`inventory/${extra}`]);
    assert.equal(s.readUse(extra).office?.coveredByQuote, false);
    setCharge(extra, false);
    assert.deepEqual(offered(), []);
    assert.equal(s.readUse(extra).office?.coveredByQuote, true);
    setCharge(byField, true);
    assert.deepEqual(offered(), [`inventory/${byField}`]);
  });

  test("loses no charged part when the way a job is billed changes", () => {
    const s = shop();
    const partId = s.addPart();
    const jobId = s.addJob();
    const offered = () => s.billable().map(({ ref }) => ref);
    const bill = (billing: string, version: number) => {
      const values = { title: "Fix the panel", customerId: s.customerId, notes: "" };
      s.as("manager", "base.editJob", { ...values, id: jobId, version, billing });
    };
    const before = s.take(partId, 1_00, "field", { jobId });
    s.take(partId, 1_00, "manager", { jobId, charge: false });
    bill("fixed", 1);
    const during = s.take(partId, 1_00, "field", { jobId });
    assert.deepEqual(offered(), [`inventory/${before}`]);
    // The price covered this one. By hours and parts, nothing else pays for it.
    bill("actual", 2);
    assert.deepEqual(offered(), [`inventory/${before}`, `inventory/${during}`]);
  });

  test("tells the form whether the job has a fixed price", () => {
    const s = shop();
    const ask = (jobId: string | null) => s.as("manager", "inventory.job", { jobId });
    assert.deepEqual(ask(s.addJob({ billing: "fixed" })), { fixedPrice: true });
    assert.deepEqual(ask(s.jobId), { fixedPrice: false });
    assert.equal(ask(null), null);
  });

  test("cannot charge for something that was put back, or that is not a use", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 1_00);
    s.as("field", "inventory.undoUse", { id: useId, reason: "Not needed" });
    const nothing = "There is nothing to charge here.";
    const input = { id: useId, version: 2, charge: true };
    s.refused("manager", "setCharge", input, "conflict", nothing);
    const counted = s.readPart(partId).moves.find(({ kind }) => kind === "counted")?.id;
    s.refused("manager", "setCharge", { ...input, id: counted }, "conflict", nothing);
  });

  test("keeps the work while Inventory is off", () => {
    const s = shop();
    s.take(s.addPart(), 1_00);
    const before = s.billable();
    s.turn("inventory", false);
    assert.deepEqual(s.billable(), []);
    s.turn("inventory", true);
    assert.deepEqual(s.billable(), before);
  });
});

describe("counting", () => {
  test("adds the difference, up or down, and says why", () => {
    const s = shop();
    const partId = s.addPart();
    const count = (counted: number, seen: number) =>
      s.as("manager", "inventory.count", { partId, counted, seen, reason: "Monthly count" });
    count(8_00, 6_00);
    assert.equal(s.onHand(partId), 8_00);
    count(0, 8_00);
    assert.equal(s.onHand(partId), 0);
    assert.equal(s.history(`inventory/${partId}`)[0], "Counted 0, it was 8: Monthly count");
  });

  test("is refused with an old number, the same number or no reason", () => {
    const s = shop();
    const partId = s.addPart({ onHand: 9_00 });
    s.take(partId, 1_00);
    const input = { partId, counted: 7_00, seen: 9_00, reason: "Monthly count" };
    const changed = "The count changed while you had this open. It is now 8. Check again.";
    s.refused("manager", "count", input, "conflict", changed);
    s.refused(
      "manager",
      "count",
      { ...input, counted: 8_00, seen: 8_00 },
      "invalid",
      CHECK_FIELDS,
      {
        counted: "This is the same as the current count.",
      },
    );
    s.refused("manager", "count", { ...input, seen: 8_00, reason: "" }, "invalid", CHECK_FIELDS, {
      reason: "This is required.",
    });
  });
});

describe("a part", () => {
  test("keeps its unit once it was counted or ordered", () => {
    const s = shop();
    const message = "This part was already counted this way. Add a new part instead.";
    const changeUnit = (partId: string) => ({
      ...PART,
      active: true,
      id: partId,
      version: 1,
      unit: "box",
    });
    const counted = s.addPart();
    s.refused("manager", "editPart", changeUnit(counted), "invalid", CHECK_FIELDS, {
      unit: message,
    });
    const ordered = s.addPart({ onHand: 0 });
    s.order(ordered);
    s.refused("manager", "editPart", changeUnit(ordered), "invalid", CHECK_FIELDS, {
      unit: message,
    });
    const fresh = s.addPart({ onHand: 0 });
    s.edit(fresh, { unit: "box" });
    assert.equal(s.readPart(fresh).part.unit, "box");
  });

  test("cannot be put away with an open order, or edited from an old page", () => {
    const s = shop();
    const partId = s.addPart();
    const orderId = s.order(partId);
    const input = { ...PART, id: partId, version: 1, active: false };
    const openOrder = "Close the open order for this part first.";
    s.refused("manager", "editPart", input, "conflict", openOrder);
    s.as("manager", "inventory.cancelOrder", { id: orderId, reason: "Not needed" });
    s.edit(partId, { active: false });
    const old = changedMeanwhile(`${BY_ME}Marked the part as no longer in use`);
    s.refused("manager", "editPart", { ...input, active: true }, "conflict", old);
    assert.equal(s.history(`inventory/${partId}`)[0], "Marked the part as no longer in use");
  });

  test("is low at the warning level, unless it is on order or not in use", () => {
    const s = shop();
    const partId = s.addPart();
    const attention = (role: Role) => {
      const today: { attention: { text: string; detail: string; moduleName: string }[] } = s.as(
        role,
        "base.today",
      );
      return today.attention
        .filter(({ moduleName }) => moduleName === "Inventory")
        .map(({ text, detail }) => `${text}, ${detail}`);
    };
    assert.deepEqual(attention("manager"), []);
    s.take(partId, 1_00);
    assert.deepEqual(attention("manager"), ["Low stock: 20 amp breaker, 5 left"]);
    assert.deepEqual(attention("field"), []);
    const orderId = s.order(partId);
    assert.deepEqual(attention("manager"), []);
    s.as("manager", "inventory.cancelOrder", { id: orderId, reason: "Too dear" });
    assert.equal(attention("manager").length, 1);
    s.edit(partId, { active: false });
    assert.deepEqual(attention("manager"), []);
  });

  test("comes first in the list when it is low", () => {
    const s = shop();
    s.addPart({ name: "Anchor", onHand: 50_00 });
    s.addPart({ name: "Wire nut", onHand: 1_00 });
    s.addPart({ name: "Tape", onHand: 0 });
    const parts: PartView[] = s.as("field", "inventory.parts");
    assert.deepEqual(
      parts.map(({ name }) => name),
      ["Tape", "Wire nut", "Anchor"],
    );
  });
});

describe("an order with Approvals on", () => {
  test("the order and its approval keep the same price and currency", () => {
    const s = shop();
    const part = s.addPart();
    const id = s.order(part);
    s.decide(true);
    s.edit(part, { costCents: 11_00 });
    const start: { company: object } = s.as("owner", "base.start");
    const { review }: { review: string } = s.as("owner", "base.currencyImpact");
    assert.ok(review);
    s.as("owner", "base.saveCompany", {
      ...start.company,
      currency: "EUR",
      currencyReview: `${review}:EUR`,
    });
    const order = s.readOrder(id);
    const requests: { currency: string }[] = s.as("owner", "approvals.requests");
    assert.equal(order.totalCents, 196_00);
    assert.equal(order.currency, "USD");
    assert.equal(requests[0]?.currency, order.currency);
  });

  test("waits for a yes from someone else", () => {
    const s = shop();
    const partId = s.addPart();
    const orderId = s.order(partId);
    assert.equal(s.readOrder(orderId).state, "waiting");
    assert.equal(s.readPart(partId).part.onOrder, true);
    const requests: Record<string, unknown>[] = s.as("owner", "approvals.requests");
    const { kind, title, amountCents, reason, about } = requests[0] ?? {};
    assert.deepEqual(
      { kind, title, amountCents, reason, about },
      {
        kind: "Reorder",
        title: "20 x 20 amp breaker",
        amountCents: 196_00,
        reason: "6 left, reorder at 5",
        about: `inventory/${orderId}`,
      },
    );
    assert.throws(
      () => s.decide(true, "", "manager"),
      /You asked for this, so someone else has to decide/,
    );
    const receive = { id: orderId, quantity: 20_00 };
    s.refused("manager", "receive", receive, "conflict", "This order is not approved yet.");
    s.decide(true);
    const { state, decidedByName } = s.readOrder(orderId);
    assert.deepEqual([state, decidedByName], ["approved", "Olive Owner"]);
    s.as("manager", "inventory.receive", receive);
    assert.equal(s.onHand(partId), 26_00);
  });

  test("allows one open order for a part", () => {
    const s = shop();
    const partId = s.addPart();
    const input = { partId, quantity: 1_00, unitCents: 0 };
    const open = "There is already an open order for this part.";
    s.order(partId);
    s.refused("manager", "order", input, "conflict", open);
    s.decide(true);
    s.refused("manager", "order", input, "conflict", open);
  });

  test("closes on a no, and keeps the reason away from field workers", () => {
    const s = shop();
    const partId = s.addPart();
    const orderId = s.order(partId);
    s.decide(false, "$196 is too much");
    const { state, answer } = s.readOrder(orderId);
    assert.deepEqual([state, answer], ["declined", "$196 is too much"]);
    const closed = "This order is closed.";
    s.refused("manager", "receive", { id: orderId, quantity: 1_00 }, "conflict", closed);
    s.refused("manager", "cancelOrder", { id: orderId, reason: "x" }, "conflict", closed);
    const line = "The order for 20 x 20 amp breaker was declined";
    assert.equal(s.history(`inventory/${orderId}`)[0], `${line}: $196 is too much`);
    assert.equal(s.history(`inventory/${partId}`, "field")[0], line);
    s.order(partId);
  });

  test("takes back its request when it is cancelled", () => {
    const s = shop();
    const orderId = s.order(s.addPart());
    assert.equal(s.waitingRequests(), 1);
    s.as("manager", "inventory.cancelOrder", { id: orderId, reason: "Found a box" });
    assert.equal(s.waitingRequests(), 0);
    assert.equal(s.readOrder(orderId).state, "cancelled");
  });

  test("ignores an answer that is late, or about a record of another module", () => {
    const s = shop();
    const partId = s.addPart();
    const cancelled = s.order(partId);
    s.as("manager", "inventory.cancelOrder", { id: cancelled, reason: "Found a box" });
    const waiting = s.order(partId);
    s.as("owner", "billing.sayYes", { ref: `inventory/${cancelled}` });
    s.as("owner", "billing.sayYes", { ref: `expenses/${waiting}` });
    assert.equal(s.readOrder(cancelled).state, "cancelled");
    assert.equal(s.readOrder(waiting).state, "waiting");
  });

  test("cannot be decided while Inventory is off", () => {
    const s = shop();
    s.order(s.addPart());
    s.turn("inventory", false);
    assert.throws(() => s.decide(true), /Turn on Inventory to decide this\. It came from there\./);
    s.turn("inventory", true);
    s.decide(true);
  });
});

describe("receiving", () => {
  const approvedOrder = () => {
    const s = shop({ on: ["inventory"] });
    const partId = s.addPart();
    return { s, partId, orderId: s.order(partId) };
  };

  test("closes the order when fewer came, and the rest can be ordered again", () => {
    const { s, partId, orderId } = approvedOrder();
    s.as("manager", "inventory.receive", { id: orderId, quantity: 12_00 });
    assert.equal(s.onHand(partId), 18_00);
    assert.equal(s.readOrder(orderId).state, "received");
    assert.equal(s.readPart(partId).part.onOrder, false);
    const line = "Received 12 x 20 amp breaker, 20 were ordered";
    assert.equal(s.history(`inventory/${partId}`)[0], line);
    s.order(partId, 8_00);
  });

  test("happens once", () => {
    const { s, partId, orderId } = approvedOrder();
    const input = { id: orderId, quantity: 20_00 };
    s.as("manager", "inventory.receive", input);
    s.refused("manager", "receive", input, "conflict", "This order is closed.");
    const cancel = { id: orderId, reason: "x" };
    s.refused("manager", "cancelOrder", cancel, "conflict", "This order is closed.");
    assert.equal(s.onHand(partId), 26_00);
  });
});

describe("an order with Approvals off", () => {
  test("is ready to receive at once, and says nobody was asked", () => {
    const s = shop({ on: ["inventory"] });
    const partId = s.addPart();
    const orderId = s.order(partId);
    const { state, decidedBy } = s.readOrder(orderId);
    assert.deepEqual([state, decidedBy], ["approved", null]);
    assert.equal(s.readPart(partId).office?.ordersNeedApproval, false);
    const line = "Ordered 20 x 20 amp breaker. Approvals was off, so no approval was needed";
    assert.equal(s.history(`inventory/${orderId}`)[0], line);
  });

  test("that was already waiting can be cancelled and placed again", () => {
    const s = shop();
    const partId = s.addPart();
    const orderId = s.order(partId);
    assert.equal(s.readOrder(orderId).note, "");
    s.turn("approvals", false);
    const { state, note } = s.readOrder(orderId);
    assert.equal(state, "waiting");
    const stuck =
      "Its request is in Approvals, which is off. Cancel this and order again, or turn Approvals on.";
    assert.equal(note, stuck);
    const receive = { id: orderId, quantity: 20_00 };
    s.refused("manager", "receive", receive, "conflict", "This order is not approved yet.");
    const attention = () => {
      const day: { attention: { ref: string; text: string }[] } = s.as("manager", "base.today");
      const ours = day.attention.filter(({ ref }) => ref.startsWith("inventory/"));
      return ours.map(({ ref, text }) => [ref, text]);
    };
    const line = [`inventory/${orderId}`, "20 x 20 amp breaker"];
    assert.deepEqual(attention(), [line]);
    s.as("manager", "inventory.cancelOrder", { id: orderId, reason: "Approvals is off" });
    assert.deepEqual(attention(), []);
    const again = s.order(partId);
    s.turn("approvals", true);
    assert.equal(s.waitingRequests(), 0);
    assert.equal(s.readOrder(again).state, "approved");
    s.as("manager", "inventory.receive", { ...receive, id: again });
  });

  test("keeps the request of an order that still waits when Approvals comes back", () => {
    const s = shop();
    const orderId = s.order(s.addPart());
    s.turn("approvals", false);
    s.turn("approvals", true);
    assert.equal(s.waitingRequests(), 1);
    s.decide(true);
    assert.equal(s.readOrder(orderId).state, "approved");
  });
});

describe("a field worker", () => {
  test("never gets a price or an order, on any page", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 1_00);
    const orderId = s.order(partId);
    s.refused("field", "record", { id: orderId }, "missing", NOT_HERE);
    assert.throws(() => s.history(`inventory/${orderId}`, "field"), { message: NOT_HERE });

    const seen = [
      s.as("field", "inventory.parts"),
      s.readPart(partId, "field"),
      s.readUse(useId, "field"),
      s.as("field", "base.job", { id: s.jobId }),
      s.as("field", "base.today"),
      s.history(`inventory/${partId}`, "field"),
      s.history(`jobs/${s.jobId}`, "field"),
    ];
    const shown = JSON.stringify(seen);
    // Neither a money field nor the cost, the price or the total of the order.
    assert.doesNotMatch(shown, /Cents|"charge"|"taxable"|980|1850|19600|9\.8|18\.5|\$/);
    assert.ok(!shown.includes(orderId));
  });

  test("cannot manage parts, counts or orders", () => {
    const s = shop();
    const partId = s.addPart();
    const useId = s.take(partId, 1_00);
    const no = "Your role does not allow this.";
    const reason = "x";
    for (const [operation, input] of Object.entries({
      addPart: { ...PART, onHand: 0 },
      editPart: { ...PART, active: true, id: partId, version: 1 },
      count: { partId, counted: 1_00, seen: 5_00, reason },
      setCharge: { id: useId, version: 1, charge: false },
      order: { partId, quantity: 1_00, unitCents: 0 },
      receive: { id: "none", quantity: 1_00 },
      cancelOrder: { id: "none", reason },
      orders: {},
    })) {
      s.refused("field", operation, input, "forbidden", no);
    }
  });

  test("sees uses on the job, with amounts only for the office", () => {
    const s = shop();
    const useId = s.take(s.addPart(), 3_00);
    const related = (role: Role) => {
      const page: { related: { moduleId: string; value: { records: RecordSummary[] } }[] } = s.as(
        role,
        "base.job",
        { id: s.jobId },
      );
      return page.related.find(({ moduleId }) => moduleId === "inventory")?.value;
    };
    const start = { label: "Use parts", path: `inventory/use?job=${s.jobId}` };
    const record = {
      ref: `inventory/${useId}`,
      title: "3 x 20 amp breaker",
      state: "Used",
      tone: "neutral",
      day: "2026-03-10",
    };
    assert.deepEqual(related("field"), { records: [record], start });
    assert.deepEqual(related("manager"), { records: [{ ...record, amountCents: 55_50 }], start });
    s.as("manager", "base.setJobState", { id: s.jobId, state: "cancelled" });
    assert.deepEqual(related("field"), { records: [record] });
  });

  test("sees no amount for parts the quote already covers", () => {
    const s = shop();
    const partId = s.addPart();
    const jobId = s.addJob({ billing: "fixed" });
    const covered = s.take(partId, 1_00, "field", { jobId });
    const charged = s.take(partId, 1_00);
    assert.equal(s.readUse(covered).office?.coveredByQuote, true);
    assert.equal(s.readUse(charged).office?.coveredByQuote, false);
    const page: { related: { moduleId: string; value: { records: RecordSummary[] } }[] } = s.as(
      "manager",
      "base.job",
      { id: jobId },
    );
    const own = page.related.find(({ moduleId }) => moduleId === "inventory");
    assert.deepEqual(
      own?.value.records.map(({ ref, amountCents }) => [ref, amountCents]),
      [[`inventory/${covered}`, undefined]],
    );
  });
});

/** Small repeatable random numbers, so a failure can be run again. */
function randomFrom(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48_271) % 2_147_483_647;
    return state % below;
  };
}

test("no run of uses, undos, counts and receipts takes a count below zero", () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const random = randomFrom(seed);
    const storage = createMemoryStorage();
    const s = shop({ on: ["inventory"], storage });
    const partId = s.addPart();
    const taken: { useId: string; quantity: number }[] = [];
    let expected = 6_00;

    for (let step = 0; step < 60; step += 1) {
      const quantity = 1 + random(8_00);
      const kind = random(4);
      if (kind === 0 && quantity > expected) {
        assert.throws(() => s.take(partId, quantity), /only [\d.]+ left/);
      } else if (kind === 0) {
        taken.push({ useId: s.take(partId, quantity), quantity });
        expected -= quantity;
      } else if (kind === 1) {
        const [use] = taken.splice(random(taken.length || 1), 1);
        if (!use) continue;
        s.as("manager", "inventory.undoUse", { id: use.useId, reason: "x" });
        expected += use.quantity;
      } else if (kind === 2 && quantity !== expected) {
        const input = { partId, counted: quantity, seen: expected, reason: "x" };
        s.as("manager", "inventory.count", input);
        expected = quantity;
      } else if (kind === 3) {
        s.as("manager", "inventory.receive", { id: s.order(partId), quantity });
        expected += quantity;
      }
      const moves = storage.list("acme", "inventory_moves").filter(({ undone }) => !undone);
      const total = moves.reduce((sum, { change }) => sum + Number(change), 0);
      assert.deepEqual([s.onHand(partId), total], [expected, expected], `seed ${seed}`);
      assert.ok(expected >= 0);
    }
  }
});

test("the sample has the counts, amounts and requests the demo story promises", () => {
  const { engine } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const as = (personId: string, moduleId: string, name: string, input: object = {}) =>
    engine.run(
      { companyId: "sample", personId },
      moduleId,
      name,
      input,
      undefined,
      undefined,
      "USD",
    ) as never;

  const parts: PartView[] = as("dana", "inventory", "parts");
  assert.deepEqual(
    Object.fromEntries(
      parts.map(({ id: partId, onHand, low, onOrder }) => [partId, [onHand / 100, low, onOrder]]),
    ),
    {
      "part-breaker": [6, false, false],
      "part-cable": [400, false, false],
      "part-outlet": [36, false, false],
      "part-conduit": [8, true, false],
      "part-filter": [5, false, true],
    },
  );

  const partsTotal = (jobId: string) => {
    const page: { related: { moduleId: string; value: { records: RecordSummary[] } }[] } = as(
      "dana",
      "base",
      "job",
      { id: jobId },
    );
    const records = page.related.find(({ moduleId }) => moduleId === "inventory")?.value.records;
    return records?.reduce((total, { amountCents = 0 }) => total + amountCents, 0);
  };
  assert.equal(partsTotal("novak-breaker"), 79_50);
  assert.equal(partsTotal("mill-cooler-job"), 292_00);
  assert.equal(partsTotal("mill-outage"), 55_50);

  const orders: OrderView[] = as("dana", "inventory", "orders");
  assert.deepEqual(
    orders.map(({ id: orderId, state, askedBy, totalCents }) => [
      orderId,
      state,
      askedBy,
      totalCents,
    ]),
    [["order-filter", "waiting", "omar", 150_00]],
  );
});

test("the demo guide asks for parts once the job exists", () => {
  const { engine } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const as = (personId: string, moduleId: string, name: string, input: object = {}) =>
    engine.run(
      { companyId: "sample", personId },
      moduleId,
      name,
      input,
      undefined,
      undefined,
      "USD",
    ) as never;
  const step = () => {
    const steps: { text: string; path: string; done: boolean }[] = as("theo", "base", "guide");
    return steps.find(({ text }) => text === "Use parts on the job");
  };
  assert.equal(step(), undefined);

  const version = () => {
    const page: { deal: { version: number } } = as("rosa", "pipeline", "deal", {
      id: "willow-lighting",
    });
    return page.deal.version;
  };
  const { review }: { review: string } = as("rosa", "pipeline", "deal", { id: "willow-lighting" });
  as("rosa", "pipeline", "sendQuote", { id: "willow-lighting", version: version(), review });
  const { jobId }: { jobId: string } = as("rosa", "pipeline", "winDeal", {
    id: "willow-lighting",
    version: version(),
  });
  assert.deepEqual([step()?.path, step()?.done], [`inventory/use?job=${jobId}`, false]);
  const used = [{ partId: "part-outlet", quantity: 1_00 }];
  as("theo", "inventory", "use", { jobId, parts: used, charge: true });
  assert.equal(step()?.done, true);
});
