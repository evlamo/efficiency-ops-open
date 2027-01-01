/* What people can do with a cost inside Expenses. links.test.ts covers it together with other modules. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { changedMeanwhile, NOT_HERE, NOT_HERE_TO_CHANGE } from "../../../tests/support.ts";
import {
  addCost,
  addJob,
  assertRefused,
  type Company,
  historyOf,
  letManagerIn,
  offered,
  openCompany,
  read,
  requests,
  turn,
} from "./test-company.ts";

type Office = "owner" | "manager";

const ABOVE = { amountCents: 100_01 };
const OWN = "This is your own expense, so someone else has to approve it.";
const CANNOT_PAY = "Some of these can no longer be reimbursed. Check the list and try again.";

const withoutApprovals = () => openCompany(["expenses", "invoices"]);

const payBack = (company: Company, role: Office, ids: string[]) =>
  company.as(role, "expenses.payBack", {
    costs: ids.map((id) => ({ id, version: read(company, id).cost.version })),
  });

const decide = (company: Company, role: Office, id: string, answer: object) =>
  company.as(role, "expenses.decide", { id, approve: false, answer: "", ...answer });

const cancel = (company: Company, role: Office | "field", id: string) =>
  company.as(role, "expenses.cancel", { id, reason: "Entered twice" });

const setCharge = (company: Company, id: string, jobId: string | null, charge: boolean) => {
  const { version } = read(company, id).cost;
  return company.as("manager", "expenses.setCharge", { id, version, jobId, charge });
};

const cancelJob = (company: Company, id: string) =>
  company.as("owner", "base.setJobState", { id, version: 1, state: "cancelled" });

const saveSettings = (company: Company, changes: object) => {
  const values = { limitCents: 100_00, taxCosts: false, ...changes };
  company.as("owner", "base.saveModuleSettings", { id: "expenses", values });
};

const assertAddRefused = (company: Company, changes: object, fields: Record<string, string>) =>
  assertRefused(company, () => addCost(company, "field", changes), { kind: "invalid", fields });

describe("handing in a cost", () => {
  test("goes through at the limit and waits one cent above it", () => {
    const company = openCompany();
    const atLimit = addCost(company, "field", { amountCents: 100_00 });
    const { cost } = read(company, atLimit);
    assert.deepEqual([cost.state, cost.decidedBy], ["approved", null]);
    assert.deepEqual(historyOf(company, atLimit), [
      "Submitted: Lift rental, $100.00",
      "Within the limit, so no approval was needed",
    ]);
    assert.equal(requests(company).length, 0);

    const above = addCost(company, "field", ABOVE);
    assert.equal(read(company, above).cost.state, "waiting");
    assert.equal(requests(company).length, 1);
  });

  test("follows the limit in the settings, for every role", () => {
    const company = openCompany();
    saveSettings(company, { limitCents: 50_00 });
    for (const role of ["owner", "manager", "field"] as const) {
      const id = addCost(company, role, { amountCents: 50_01 });
      assert.equal(read(company, id).cost.state, "waiting", role);
    }
  });

  test("is always for the person who hands it in", () => {
    const company = openCompany();
    const { personId } = company.owner;
    const id = addCost(company, "field", { ...ABOVE, personId, state: "approved" });
    const { cost } = read(company, id);
    assert.notEqual(cost.personId, personId);
    assert.equal(cost.state, "waiting");
  });

  test("takes today's receipt but not tomorrow's", () => {
    const company = openCompany();
    addCost(company, "field", { day: "2026-03-10" });
    const words = "Pick the date on the receipt. It cannot be in the future.";
    assertAddRefused(company, { day: "2026-03-11" }, { day: words });
  });

  test("takes an old receipt, and no year typed as 26", () => {
    const company = openCompany();
    addCost(company, "field", { day: "2025-01-10" });
    const words = "Mar 9, 0026. Did you mean 2026?";
    assertAddRefused(company, { day: "0026-03-09" }, { day: words });
  });

  test("needs a job that is open before the customer can be charged", () => {
    const company = openCompany();
    const words = "Pick a job first. The customer comes from the job.";
    assertAddRefused(company, { charge: true }, { charge: words });

    const jobId = addJob(company);
    cancelJob(company, jobId);
    const cancelled = { jobId: "This job was canceled. Pick another." };
    assertAddRefused(company, { jobId }, cancelled);
    assertAddRefused(company, { jobId, charge: true }, cancelled);
  });

  test("offers to charge the customer only where the cost can be billed", () => {
    const company = openCompany();
    const mayCharge = (role: Office | "field", jobId: string | null) =>
      company.as(role, "expenses.mayCharge", { jobId });
    const [open, fixed, cancelled] = [addJob(company), addJob(company, "fixed"), addJob(company)];
    cancelJob(company, cancelled);
    const asked = [null, open, fixed, cancelled];
    assert.deepEqual(
      asked.map((id) => mayCharge("field", id)),
      [false, true, false, false],
    );
    assert.deepEqual(
      asked.map((id) => mayCharge("manager", id)),
      [false, true, true, false],
    );
  });

  test("lets only the office charge the customer on top of a fixed price", () => {
    const company = openCompany();
    const jobId = addJob(company, "fixed");
    const words = "This job has a fixed price, so only the office can charge extra.";
    assertAddRefused(company, { jobId, charge: true }, { charge: words });

    const id = addCost(company, "field", { jobId });
    assert.deepEqual(offered(company), []);
    setCharge(company, id, jobId, true);
    addCost(company, "manager", { jobId, charge: true });
    assert.equal(offered(company).length, 2);
  });
});

describe("a receipt photo", () => {
  const LARGEST = "data:image/jpeg;base64,/9j/".padEnd(280_000, "A");

  test("is kept up to the size limit, and only sent with its own cost", () => {
    const company = openCompany();
    const id = addCost(company, "field", { receipt: LARGEST });
    assert.equal(read(company, id, "field").receipt, LARGEST);
    const lists = [
      company.as("field", "expenses.mine"),
      company.as("manager", "expenses.all"),
      company.as("manager", "expenses.toPayBack"),
    ].map((list) => JSON.stringify(list));
    for (const list of lists) {
      assert.ok(list.includes('"hasReceipt":true'));
      assert.ok(list.length < 2000, "a list carries the photo");
    }
  });

  test("may be left out", () => {
    const company = openCompany();
    const { cost, receipt } = read(company, addCost(company, "field"));
    assert.deepEqual([cost.hasReceipt, receipt], [false, ""]);
  });

  test("is refused when it is too large or not a picture", () => {
    const company = openCompany();
    const tooLarge = "This picture is too large. Use one under 200 KB.";
    assertAddRefused(company, { receipt: `${LARGEST}A` }, { receipt: tooLarge });
    const notAPicture = [
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:image/jpeg;base64,PHN2Zz4=",
      "https://example.com/receipt.jpg",
    ];
    for (const receipt of notAPicture) {
      assertAddRefused(company, { receipt }, { receipt: "Use a PNG, JPEG or WebP picture." });
    }
  });
});

describe("deciding while Approvals is off", () => {
  test("is for someone else in the office", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field", ABOVE);
    decide(company, "manager", id, { approve: true });
    const { cost } = read(company, id);
    assert.deepEqual([cost.state, cost.decidedByName], ["approved", "Mina Manager"]);
    assert.deepEqual(historyOf(company, id).slice(1), [
      "Above the limit, so an owner or office manager has to approve it",
      "Approved",
    ]);
  });

  test("is never for your own cost, not even as the owner", () => {
    const company = withoutApprovals();
    for (const [role, other] of [
      ["owner", "manager"],
      ["manager", "owner"],
    ] as const) {
      const id = addCost(company, role, ABOVE);
      assert.equal(read(company, id, role).whyNotDecide, OWN);
      assert.equal(read(company, id, other).whyNotDecide, null);
      const own = () => decide(company, role, id, { approve: true });
      assertRefused(company, own, { kind: "forbidden", message: OWN });
      decide(company, other, id, { approve: true });
    }
  });

  test("needs a reason for a no, which the person who asked can read", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field", ABOVE);
    const fields = { answer: "Give a reason, so they know what to change." };
    assertRefused(company, () => decide(company, "owner", id, {}), { kind: "invalid", fields });
    decide(company, "owner", id, { answer: "Use the shop account" });
    const { cost } = read(company, id, "field");
    assert.deepEqual([cost.state, cost.answer], ["declined", "Use the shop account"]);
  });

  test("happens once, and never for a cost that did not need it", () => {
    const company = withoutApprovals();
    const decided = addCost(company, "field", ABOVE);
    decide(company, "owner", decided, { approve: true });
    const small = addCost(company, "field");
    for (const id of [decided, small]) {
      const again = () => decide(company, "manager", id, { answer: "Changed my mind" });
      const message = "This expense was already approved or declined.";
      assertRefused(company, again, { kind: "conflict", message });
    }
  });
});

describe("cancelling", () => {
  test("is for field workers while it waits, and for the office also later", () => {
    const company = withoutApprovals();
    const waiting = addCost(company, "field", ABOVE);
    cancel(company, "field", waiting);
    const { cost } = read(company, waiting);
    assert.deepEqual([cost.state, cost.answer], ["cancelled", "Entered twice"]);

    const approved = addCost(company, "field");
    const message = "This is already approved. Only the office can cancel it.";
    assert.equal(read(company, approved, "field").whyNotCancel, message);
    const byWorker = () => cancel(company, "field", approved);
    assertRefused(company, byWorker, { kind: "forbidden", message });
    cancel(company, "manager", approved);
    assert.equal(read(company, approved).cost.state, "cancelled");
  });

  test("needs a reason", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field", ABOVE);
    const noReason = () => company.as("field", "expenses.cancel", { id, reason: "" });
    assertRefused(company, noReason, { kind: "invalid", fields: { reason: "This is required." } });
  });

  test("leaves a closed cost alone, and so does changing its job", () => {
    const company = withoutApprovals();
    const cancelled = addCost(company, "field", ABOVE);
    cancel(company, "field", cancelled);
    const declined = addCost(company, "field", ABOVE);
    decide(company, "owner", declined, { answer: "No" });
    const closed = { kind: "conflict", message: "This expense is already closed." } as const;
    for (const id of [cancelled, declined]) {
      assertRefused(company, () => cancel(company, "owner", id), closed);
      assertRefused(company, () => setCharge(company, id, null, false), closed);
    }
  });

  test("waits until a payback is undone", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field");
    payBack(company, "owner", [id]);
    const message = "This was reimbursed. Undo the reimbursement before you cancel it.";
    assertRefused(company, () => cancel(company, "owner", id), { kind: "conflict", message });
    company.as("owner", "expenses.undoPayBack", { id, reason: "Wrong person" });
    cancel(company, "owner", id);
    assert.equal(read(company, id).cost.state, "cancelled");
  });
});

describe("billing a cost", () => {
  test("offers approved costs marked for the customer, at the amount on the receipt", () => {
    const company = withoutApprovals();
    const jobId = addJob(company);
    const id = addCost(company, "field", { jobId, charge: true });
    addCost(company, "field", { jobId });
    addCost(company, "field", { ...ABOVE, jobId, charge: true });
    assert.deepEqual(offered(company), [
      {
        ref: `expenses/${id}`,
        jobId,
        description: "Lift rental",
        quantity: 100,
        unitCents: 20_00,
        taxable: false,
        coveredByQuote: false,
      },
    ]);
    saveSettings(company, { taxCosts: true });
    assert.equal(offered(company)[0]?.taxable, true);
  });

  test("leaves out other customers", () => {
    const company = withoutApprovals();
    addCost(company, "field", { jobId: addJob(company), charge: true });
    const other: { id: string } = company.as("owner", "base.addCustomer", { name: "Second" });
    assert.deepEqual(offered(company, other.id), []);
  });

  test("happens once, and holds the cost still until the invoice lets go", () => {
    const company = withoutApprovals();
    const jobId = addJob(company);
    const id = addCost(company, "field", { jobId, charge: true });
    company.as("owner", "invoices.take", { ref: `expenses/${id}` });
    assert.deepEqual(offered(company), []);
    assert.equal(read(company, id).cost.isBilled, true);
    assert.equal(read(company, id).invoice?.title, "Draft");
    assert.equal(read(company, id, "field").invoice, null);

    const message =
      "This is on an invoice, so it cannot change. Void or delete that invoice first.";
    const assertHeld = () => {
      const billed = { kind: "conflict", message } as const;
      assertRefused(company, () => cancel(company, "owner", id), billed);
      assertRefused(company, () => setCharge(company, id, null, false), billed);
    };
    assertHeld();
    // Turning Invoices off must not free the work, or it could be billed again later.
    turn(company, "invoices", false);
    assertHeld();
    turn(company, "invoices", true);
    assert.deepEqual(offered(company), []);

    company.as("owner", "invoices.release");
    assert.equal(offered(company).length, 1);
    setCharge(company, id, jobId, false);
    assert.deepEqual(offered(company), []);
  });

  test("follows the job the office picks, and stops when the cost is cancelled", () => {
    const company = withoutApprovals();
    const jobId = addJob(company);
    const id = addCost(company, "field");
    setCharge(company, id, jobId, true);
    assert.equal(offered(company)[0]?.jobId, jobId);
    const history = historyOf(company, id).at(-1) ?? "";
    assert.match(history, /^For J-\d+ Fix the lights\. Charged to the customer$/);
    cancel(company, "owner", id);
    assert.deepEqual(offered(company), []);
  });

  test("checks the job again when the office changes it", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field");
    assertRefused(company, () => setCharge(company, id, null, true), {
      kind: "invalid",
      fields: { charge: "Pick a job first. The customer comes from the job." },
    });
    const jobId = addJob(company);
    setCharge(company, id, jobId, false);
    const late = { id, version: 1, jobId, charge: true };
    assertRefused(company, () => company.as("owner", "expenses.setCharge", late), {
      kind: "conflict",
      message: changedMeanwhile(
        "Mina Manager: For J-101 Fix the lights. Not charged to a customer",
      ),
    });

    // Work on a job that was cancelled later can still be charged, but not moved there.
    cancelJob(company, jobId);
    setCharge(company, id, jobId, true);
    const other = addCost(company, "field");
    assertRefused(company, () => setCharge(company, other, jobId, true), {
      kind: "invalid",
      fields: { jobId: "This job was canceled. Pick another." },
    });
  });
});

describe("paying back", () => {
  interface Owed {
    name: string;
    totalCents: number;
    mayPay: boolean;
  }
  const owed = (company: Company): Owed[] => company.as("manager", "expenses.toPayBack");

  test("lists approved costs from people's own pockets, by person", () => {
    const company = withoutApprovals();
    addCost(company, "field");
    addCost(company, "field", { amountCents: 5_50 });
    addCost(company, "manager", { amountCents: 7_00 });
    addCost(company, "field", { paidWith: "company" });
    addCost(company, "field", ABOVE);
    cancel(company, "owner", addCost(company, "field"));
    assert.deepEqual(
      owed(company).map((row) => [row.name, row.totalCents, row.mayPay]),
      [
        ["Finn Field", 25_50, true],
        ["Mina Manager", 7_00, false],
      ],
    );
  });

  test("marks the day and the person, and happens once", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field");
    payBack(company, "manager", [id]);
    assert.equal(read(company, id).cost.paidBackOn, "2026-03-10");
    assert.deepEqual(owed(company), []);
    const refused = { kind: "conflict", message: CANNOT_PAY } as const;
    assertRefused(company, () => payBack(company, "owner", [id]), refused);
    const other = addCost(company, "field");
    assertRefused(company, () => payBack(company, "owner", [other, other]), refused);
  });

  test("is never for your own costs, with Approvals on or off", () => {
    const message = "Someone else has to reimburse your own expenses.";
    for (const company of [openCompany(), withoutApprovals()]) {
      for (const role of ["owner", "manager"] as const) {
        const own = addCost(company, role);
        const pay = () => payBack(company, role, [own]);
        assertRefused(company, pay, { kind: "forbidden", message });
      }
    }
  });

  test("marks none when one in the list is wrong", () => {
    const company = withoutApprovals();
    const good = addCost(company, "field");
    for (const changes of [ABOVE, { paidWith: "company" }]) {
      const both = [good, addCost(company, "field", changes)];
      const pay = () => payBack(company, "owner", both);
      assertRefused(company, pay, { kind: "conflict", message: CANNOT_PAY });
    }
    const pay = (id: string, version: number) => {
      const costs = [
        { id: good, version: 1 },
        { id, version },
      ];
      return company.as("owner", "expenses.payBack", { costs });
    };
    const gone = { kind: "missing", message: NOT_HERE_TO_CHANGE } as const;
    assertRefused(company, () => pay("gone", 1), gone);
    const changed = addCost(company, "field");
    setCharge(company, changed, addJob(company), true);
    assertRefused(company, () => pay(changed, 1), {
      kind: "conflict",
      message: changedMeanwhile("Mina Manager: For J-101 Fix the lights. Charged to the customer"),
    });
    assert.equal(read(company, good).cost.paidBackOn, null);
  });

  test("can be undone by someone else, and the history keeps both lines", () => {
    const company = withoutApprovals();
    const id = addCost(company, "manager");
    const undo = (role: Office) =>
      company.as(role, "expenses.undoPayBack", { id, reason: "Wrong person" });
    const notPaid = { kind: "conflict", message: "This was not reimbursed." } as const;
    assertRefused(company, () => undo("owner"), notPaid);
    payBack(company, "owner", [id]);
    const message = "This is your own expense, so someone else has to undo it.";
    assertRefused(company, () => undo("manager"), { kind: "forbidden", message });
    undo("owner");
    assert.equal(owed(company).length, 1);
    assert.deepEqual(historyOf(company, id).slice(-2), [
      "Reimbursed $20.00",
      "Undid the reimbursement: Wrong person",
    ]);
  });
});

describe("one person alone in the office", () => {
  test("decides their own cost only while nobody else could", () => {
    const company = withoutApprovals();
    const id = addCost(company, "owner", ABOVE);
    const approve = () => decide(company, "owner", id, { approve: true });
    const isAlone = () => read(company, id).isAlone;

    letManagerIn(company, false);
    assert.deepEqual([read(company, id).whyNotDecide, isAlone()], [null, true]);
    letManagerIn(company, true);
    assert.deepEqual([read(company, id).whyNotDecide, isAlone()], [OWN, false]);
    assertRefused(company, approve, { kind: "forbidden", message: OWN });
    letManagerIn(company, false);
    approve();
    assert.equal(read(company, id).cost.state, "approved");
    assert.equal(historyOf(company, id).at(-1), "Approved. No one else could decide");
  });

  test("pays back their own cost only while nobody else could, and can undo it", () => {
    const company = withoutApprovals();
    const id = addCost(company, "owner");
    const pay = () => payBack(company, "owner", [id]);
    const undo = () => company.as("owner", "expenses.undoPayBack", { id, reason: "Not sent" });
    const mayPay = () => {
      const people: { isMine: boolean; mayPay: boolean }[] = company.as(
        "owner",
        "expenses.toPayBack",
      );
      return people.map((person) => [person.isMine, person.mayPay]);
    };

    assert.deepEqual(mayPay(), [[true, false]]);
    const message = "Someone else has to reimburse your own expenses.";
    assertRefused(company, pay, { kind: "forbidden", message });
    letManagerIn(company, false);
    assert.deepEqual(mayPay(), [[true, true]]);
    pay();
    letManagerIn(company, true);
    const words = "This is your own expense, so someone else has to undo it.";
    assert.equal(read(company, id).whyNotUndoPayBack, words);
    assertRefused(company, undo, { kind: "forbidden", message: words });
    letManagerIn(company, false);
    assert.equal(read(company, id).whyNotUndoPayBack, null);
    undo();
    assert.deepEqual(historyOf(company, id).slice(-2), [
      "Reimbursed $20.00. No one else could do this",
      "Undid the reimbursement: Not sent. No one else could do this",
    ]);
  });

  test("leaves no such line on the costs of others", () => {
    const company = withoutApprovals();
    const id = addCost(company, "field", ABOVE);
    letManagerIn(company, false);
    assert.equal(read(company, id).isAlone, false);
    decide(company, "owner", id, { approve: true });
    payBack(company, "owner", [id]);
    assert.deepEqual(historyOf(company, id).slice(-2), ["Approved", "Reimbursed $100.01"]);
  });
});

describe("a field worker", () => {
  test("reaches only their own costs", () => {
    const company = openCompany();
    const own = addCost(company, "field");
    const other = addCost(company, "manager", ABOVE);
    const mine: { costs: { id: string }[]; limitCents: number } = company.as(
      "field",
      "expenses.mine",
    );
    assert.deepEqual(
      mine.costs.map(({ id }) => id),
      [own],
    );
    assert.equal(mine.limitCents, 100_00);
    const gone = { kind: "missing", message: NOT_HERE } as const;
    const goneToChange = { kind: "missing", message: NOT_HERE_TO_CHANGE } as const;
    const readHistory = () => company.as("field", "base.history", { ref: `expenses/${other}` });
    assertRefused(company, () => read(company, other, "field"), gone);
    assertRefused(company, () => cancel(company, "field", other), goneToChange);
    assertRefused(company, readHistory, gone);
  });
});

test("the office sees everyone's costs, newest first", () => {
  const company = openCompany();
  const first = addCost(company, "field");
  const second = addCost(company, "manager");
  const all: { id: string }[] = company.as("owner", "expenses.all");
  assert.deepEqual(
    all.map(({ id }) => id),
    [second, first],
  );
});
