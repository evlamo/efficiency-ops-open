/* Expenses together with Approvals, Today, job and customer pages, and the sample. */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { sampleAt } from "../../../tests/support.ts";
import type { Attention, Figure, Related } from "../../core/links.ts";
import type { Role } from "../../core/roles.ts";
import {
  addCost,
  addJob,
  answerRequest,
  assertRefused,
  type Company,
  historyOf,
  letManagerIn,
  offered,
  openCompany,
  read,
  requestFor,
  turn,
} from "./test-company.ts";

const ABOVE = { amountCents: 150_00 };
const YES = { approve: true, answer: "" };
const NO = { approve: false, answer: "Use the shop account" };

const decideHere = (company: Company, role: Role, id: string) =>
  company.as(role, "expenses.decide", { id, ...YES });

const cancelOwn = (company: Company, id: string) =>
  company.as("field", "expenses.cancel", { id, reason: "Entered twice" });

describe("a cost above the limit, with Approvals on", () => {
  test("is asked about with its amount and job", () => {
    const company = openCompany();
    const plain = requestFor(company, addCost(company, "field", ABOVE));
    assert.equal(plain?.reason, "Not for a job");
    const id = addCost(company, "field", { ...ABOVE, jobId: addJob(company) });
    const request = requestFor(company, id);
    assert.deepEqual(
      [request?.kind, request?.title, request?.amountCents, request?.state],
      ["Expense", "Lift rental", 150_00, "waiting"],
    );
    assert.match(request?.reason ?? "", /^For J-\d+ Fix the lights$/);
    assert.equal(historyOf(company, id).at(-1), "Above the limit, so it was sent to Approvals");
  });

  test("can be billed after a yes, and is closed by a no", () => {
    const company = openCompany();
    const charged = { ...ABOVE, jobId: addJob(company), charge: true };
    const approved = addCost(company, "field", charged);
    const declined = addCost(company, "field", charged);
    assert.deepEqual(offered(company), []);
    answerRequest(company, "manager", approved, YES);
    answerRequest(company, "manager", declined, NO);

    const yes = read(company, approved, "field").cost;
    assert.deepEqual([yes.state, yes.decidedByName], ["approved", "Mina Manager"]);
    const no = read(company, declined, "field").cost;
    assert.deepEqual([no.state, no.answer], ["declined", "Use the shop account"]);
    assert.equal(historyOf(company, declined).at(-1), "Declined: Use the shop account");
    assert.deepEqual(
      offered(company).map(({ ref }) => ref),
      [`expenses/${approved}`],
    );
  });

  test("is not decided here", () => {
    const company = openCompany();
    const id = addCost(company, "field", ABOVE);
    const message = "This is waiting in Approvals. Approve or decline it there.";
    assert.equal(read(company, id).requestIn, true);
    const here = () => decideHere(company, "manager", id);
    assertRefused(company, here, { kind: "conflict", message });
  });

  test("is not decided by the person who paid, here or in Approvals", () => {
    const company = openCompany();
    for (const role of ["owner", "manager"] as const) {
      const id = addCost(company, role, ABOVE);
      const message = "This is your own expense, so someone else has to approve it.";
      const here = () => decideHere(company, role, id);
      assertRefused(company, here, { kind: "forbidden", message });
      assert.throws(() => answerRequest(company, role, id, YES), /someone else/i);
      assert.equal(read(company, id).cost.state, "waiting");
    }
  });

  test("is decided in Approvals by the person who paid only when nobody else could", () => {
    const company = openCompany();
    const id = addCost(company, "owner", ABOVE);
    letManagerIn(company, false);
    const message = "This is waiting in Approvals. Approve or decline it there.";
    const here = () => decideHere(company, "owner", id);
    assertRefused(company, here, { kind: "conflict", message });
    answerRequest(company, "owner", id, YES);
    assert.equal(read(company, id).cost.state, "approved");
    assert.equal(historyOf(company, id).at(-1), "Approved. No one else could decide");
  });

  test("takes its request back when it is cancelled", () => {
    const company = openCompany();
    const id = addCost(company, "field", ABOVE);
    cancelOwn(company, id);
    assert.equal(requestFor(company, id)?.state, "withdrawn");
  });
});

describe("turning Approvals off and on", () => {
  test("withdraws what was settled here meanwhile, and keeps what was not", () => {
    const company = openCompany();
    const decided = addCost(company, "field", ABOVE);
    const cancelled = addCost(company, "field", ABOVE);
    const open = addCost(company, "field", ABOVE);
    turn(company, "approvals", false);
    assert.equal(read(company, decided).requestIn, false);
    decideHere(company, "manager", decided);
    cancelOwn(company, cancelled);
    turn(company, "approvals", true);

    assert.equal(requestFor(company, decided)?.state, "withdrawn");
    assert.equal(requestFor(company, cancelled)?.state, "withdrawn");
    assert.equal(read(company, decided).cost.state, "approved");
    answerRequest(company, "manager", open, YES);
    assert.equal(read(company, open).cost.state, "approved");
  });

  test("leaves a cost handed in meanwhile to be decided here", () => {
    const company = openCompany();
    turn(company, "approvals", false);
    const id = addCost(company, "field", ABOVE);
    turn(company, "approvals", true);
    assert.equal(requestFor(company, id), undefined);
    assert.equal(read(company, id, "manager").whyNotDecide, null);
    decideHere(company, "manager", id);
    assert.equal(read(company, id).cost.state, "approved");
  });

  test("lets no office manager past their limit with a cost handed in meanwhile", () => {
    const company = openCompany();
    turn(company, "approvals", false);
    const id = addCost(company, "field", { amountCents: 6_000_00 });
    const fromOwner = addCost(company, "owner", { amountCents: 6_000_00 });
    turn(company, "approvals", true);
    const message = "This is above your limit, so an owner has to decide.";
    assert.equal(read(company, id, "manager").whyNotDecide, message);
    const here = () => decideHere(company, "manager", id);
    assertRefused(company, here, { kind: "forbidden", message });
    // Nobody but the office manager is left to decide what the only owner handed in.
    decideHere(company, "manager", fromOwner);
    assert.equal(read(company, fromOwner).cost.state, "approved");
  });
});

test("an answer to a request from elsewhere changes nothing here", () => {
  const company = openCompany();
  const id = addCost(company, "field", ABOVE);
  const ask = { title: "A ladder", amountCents: 10_00, reason: "The old one is bent" };
  const other: { id: string } = company.as("field", "approvals.ask", ask);
  company.as("owner", "approvals.decide", { id: other.id, ...YES });
  assert.equal(read(company, id).cost.state, "waiting");
});

test("a request waits while Expenses is off", () => {
  const company = openCompany();
  const id = addCost(company, "field", ABOVE);
  turn(company, "expenses", false);
  assert.throws(() => answerRequest(company, "owner", id, YES), /Turn on Expenses/);
  assert.throws(() => read(company, id), /Expenses is turned off/);
  turn(company, "expenses", true);
  answerRequest(company, "owner", id, YES);
  assert.equal(read(company, id).cost.state, "approved");
});

describe("Today", () => {
  interface Today {
    attention: (Attention & { moduleName: string })[];
    figures: { moduleId: string; value: Figure[] }[];
  }

  function todayOf(company: Company, role: Role) {
    const { attention, figures }: Today = company.as(role, "base.today");
    return {
      lines: attention
        .filter(({ moduleName }) => moduleName === "Expenses")
        .map(({ text, detail }) => `${text} | ${detail}`),
      figures: figures.find(({ moduleId }) => moduleId === "expenses")?.value,
    };
  }

  test("asks the office to decide only what Approvals does not hold", () => {
    const alone = openCompany(["expenses"]);
    addCost(alone, "field", ABOVE);
    addCost(alone, "manager", ABOVE);
    const toDecide = "Lift rental, $150.00 | Requested by Finn Field";
    assert.deepEqual(todayOf(alone, "manager").lines, [toDecide]);
    assert.equal(todayOf(alone, "owner").lines.length, 2);
    assert.deepEqual(todayOf(alone, "field").lines, []);

    const together = openCompany();
    addCost(together, "field", ABOVE);
    assert.deepEqual(todayOf(together, "owner").lines, []);
  });

  test("tells the office whom to pay back, but not themselves", () => {
    const company = openCompany();
    addCost(company, "field");
    addCost(company, "field");
    addCost(company, "manager");
    const { lines, figures } = todayOf(company, "manager");
    assert.deepEqual(lines, ["Reimburse Finn Field | $40.00 for 2 expenses"]);
    // The line above says it with the amount, so no figure repeats it.
    assert.equal(figures, undefined);
  });

  test("shows people their declined cost for seven days, without amounts", () => {
    const company = openCompany();
    const id = addCost(company, "field", ABOVE);
    addCost(company, "field", ABOVE);
    answerRequest(company, "owner", id, NO);
    const { lines, figures } = todayOf(company, "field");
    assert.deepEqual(lines, ["Lift rental was declined | Use the shop account"]);
    assert.deepEqual(figures, [
      { label: "Your expenses waiting", value: 1, kind: "count", path: "expenses" },
    ]);
    company.wait(7);
    assert.equal(todayOf(company, "field").lines.length, 1);
    company.wait(1);
    assert.equal(todayOf(company, "field").lines.length, 0);
  });
});

interface Page {
  related: { moduleId: string; value: Related }[];
}

const panelOf = ({ related }: Page): Related | undefined =>
  related.find(({ moduleId }) => moduleId === "expenses")?.value;

describe("job and customer pages", () => {
  const jobPanel = (company: Company, role: Role, id: string) =>
    panelOf(company.as(role, "base.job", { id }));

  test("show a field worker their own costs on the job, without amounts", () => {
    const company = openCompany();
    const jobId = addJob(company);
    const own = addCost(company, "field", { jobId });
    addCost(company, "manager", { jobId });
    const panel = jobPanel(company, "field", jobId);
    assert.deepEqual(
      panel?.records.map(({ ref }) => ref),
      [`expenses/${own}`],
    );
    assert.ok(!JSON.stringify(panel).includes("Cents"));
    assert.deepEqual(panel?.start, { label: "New expense", path: `expenses/new?job=${jobId}` });
    const amounts = jobPanel(company, "manager", jobId)?.records.map((cost) => cost.amountCents);
    assert.deepEqual(amounts, [20_00, 20_00]);
  });

  test("offer no new cost on a cancelled job", () => {
    const company = openCompany();
    const id = addJob(company);
    company.as("owner", "base.setJobState", { id, version: 1, state: "cancelled" });
    assert.equal(jobPanel(company, "field", id)?.start, undefined);
  });

  test("show the costs a customer still has to be billed for", () => {
    const company = openCompany();
    const jobId = addJob(company);
    const id = addCost(company, "field", { jobId, charge: true });
    addCost(company, "field", { jobId });
    const shown = () => {
      const page: Page = company.as("owner", "base.customer", { id: company.customerId });
      return panelOf(page)?.records.map(({ ref }) => ref);
    };
    assert.deepEqual(shown(), [`expenses/${id}`]);
    company.as("owner", "invoices.take", { ref: `expenses/${id}` });
    assert.deepEqual(shown(), []);
  });
});

test("the sample shows the numbers of the shared story", () => {
  const { engine } = sampleAt(new Date("2026-03-11T15:00:00Z"));
  const ask = (moduleId: string, name: string, input: object = {}) =>
    engine.run(
      { companyId: "sample", personId: "rosa" },
      moduleId,
      name,
      input,
      undefined,
      undefined,
      "USD",
    ) as never;

  const owed: { name: string; totalCents: number }[] = ask("expenses", "toPayBack");
  const toBill = (id: string) => {
    const page: Page = ask("base", "customer", { id });
    return panelOf(page)?.records.map(({ amountCents }) => amountCents);
  };
  const costs: { id: string; state: string; paidBackByName: string }[] = ask("expenses", "all");
  const requests: { about: string | null; state: string }[] = ask("approvals", "requests");

  assert.deepEqual(
    owed.map(({ name, totalCents }) => [name, totalCents]),
    [
      ["Theo Banner", 14_00],
      ["Priya Nair", 95_00],
    ],
  );
  assert.deepEqual([toBill("novak"), toBill("mill")], [[14_00], [95_00]]);
  assert.deepEqual(
    costs.map(({ id, state, paidBackByName }) => [id, state, paidBackByName]),
    [
      ["cost-printer", "waiting", ""],
      ["cost-drill", "waiting", ""],
      ["cost-fuel", "approved", "Dana Whitlock"],
      ["cost-lift", "approved", ""],
      ["cost-parking", "approved", ""],
    ],
  );
  const waiting = requests.flatMap(({ about, state }) =>
    state === "waiting" && about?.startsWith("expenses/") ? [about] : [],
  );
  assert.deepEqual(waiting.sort(), ["expenses/cost-drill", "expenses/cost-printer"]);
});
