import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { refusal, type TestCompany, testCompany } from "../../../tests/support.ts";
import type { Role } from "../../core/roles.ts";
import type { Request } from "./schema.ts";

function ask(company: TestCompany, role: Role, amountCents = 10_000): string {
  const input = { title: "A new ladder", amountCents, reason: "The old one is bent" };
  const { id }: { id: string } = company.as(role, "approvals.ask", input);
  return id;
}

const decide = (company: TestCompany, role: Role, id: string, input: object = { approve: true }) =>
  company.as(role, "approvals.decide", { id, ...input });

function read(company: TestCompany, role: Role, id: string) {
  const result: { request: Request & { whyNot: string | null } } = company.as(
    role,
    "approvals.request",
    { id },
  );
  return result.request;
}

describe("deciding a request", () => {
  test("a purchase keeps the currency it was approved in", () => {
    const company = testCompany();
    const id = ask(company, "field");
    const { attention }: { attention: { ref: string; detail: string }[] } = company.as(
      "owner",
      "base.today",
    );
    const item = attention.find((row) => row.ref === `approvals/${id}`);
    assert.match(item?.detail ?? "", /Waiting for approval/);
    decide(company, "owner", id);
    const start: { company: object } = company.as("owner", "base.start");
    company.as("owner", "base.saveCompany", { ...start.company, currency: "EUR" });
    assert.equal(read(company, "owner", id).currency, "USD");
    assert.equal(read(company, "owner", ask(company, "field")).currency, "EUR");
  });
  test("shows up for the people who can decide, and only for them", () => {
    const company = testCompany();
    ask(company, "field");
    const waiting = (role: Role) => {
      const start: { modules: { id: string; waiting: number }[] } = company.as(role, "base.start");
      return start.modules.find(({ id }) => id === "approvals")?.waiting;
    };
    assert.deepEqual([waiting("owner"), waiting("manager"), waiting("field")], [1, 1, 0]);
  });

  test("is never done by the person who asked", () => {
    const company = testCompany();
    for (const role of ["owner", "manager"] as const) {
      const id = ask(company, role);
      assert.throws(() => decide(company, role, id), refusal("forbidden"));
      assert.match(read(company, role, id).whyNot ?? "", /someone else/);
    }
  });

  test("is done by the person who asked only when nobody else could", () => {
    const company = testCompany();
    const id = ask(company, "owner", 900_000);
    const people: { role: Role; version: number }[] = company.as("owner", "base.people");
    const manager = people.find(({ role }) => role === "manager");
    const setAccess = (active: boolean, version: number) =>
      company.as("owner", "base.editPerson", { ...manager, active, version });
    setAccess(false, 1);
    assert.throws(() => decide(company, "field", id), refusal("forbidden"));
    setAccess(true, 2);
    assert.throws(() => decide(company, "owner", id), refusal("forbidden"));
    setAccess(false, 3);
    assert.equal(read(company, "owner", id).whyNot, null);
    decide(company, "owner", id);
    const ref = `approvals/${id}`;
    const [last]: { text: string }[] = company.as("owner", "base.history", { ref });
    assert.equal(last?.text, "Approved. No one else could decide");
  });

  test("needs an owner above the limit", () => {
    const company = testCompany();
    const atLimit = ask(company, "field", 50_000);
    const above = ask(company, "field", 50_001);
    decide(company, "manager", atLimit);
    assert.throws(() => decide(company, "manager", above), refusal("forbidden"));
    decide(company, "owner", above);
    assert.equal(read(company, "field", above).state, "approved");
  });

  test("falls to a manager when the only owner asks", () => {
    const company = testCompany();
    const id = ask(company, "owner", 900_000);
    decide(company, "manager", id);
    assert.equal(read(company, "owner", id).state, "approved");
  });

  test("needs a reason for a no, which the person who asked can read", () => {
    const company = testCompany();
    const id = ask(company, "field");
    assert.throws(() => decide(company, "owner", id, { approve: false }), refusal("invalid"));
    decide(company, "owner", id, { approve: false, answer: "Borrow the one in the van" });
    assert.equal(read(company, "field", id).answer, "Borrow the one in the van");
  });

  test("happens once", () => {
    const company = testCompany();
    const id = ask(company, "field");
    decide(company, "owner", id);
    assert.throws(() => decide(company, "manager", id), refusal("conflict"));
  });
});

test("field workers see their own requests and nobody else's", () => {
  const company = testCompany();
  const mine = ask(company, "field");
  const other = ask(company, "manager");
  const visible: { id: string }[] = company.as("field", "approvals.requests");
  assert.deepEqual(
    visible.map(({ id }) => id),
    [mine],
  );
  assert.throws(() => read(company, "field", other), refusal("missing"));
});

test("only the person who asked can withdraw a request, while it is waiting", () => {
  const company = testCompany();
  const id = ask(company, "field");
  assert.throws(() => company.as("owner", "approvals.withdraw", { id }), refusal("forbidden"));
  company.as("field", "approvals.withdraw", { id });
  assert.throws(() => decide(company, "owner", id), refusal("conflict"));
  assert.throws(() => company.as("field", "approvals.withdraw", { id }), refusal("conflict"));
});

test("a request waits while the module it came from is off", () => {
  const company = testCompany();
  const people = { customerId: company.customerId, ownerId: company.owner.personId };
  const deal: { id: string } = company.as("manager", "pipeline.addDeal", { title: "X", ...people });
  const lines = [{ description: "Work", quantity: 100, unitCents: 10_000, taxable: true }];
  const quote = { id: deal.id, version: 1, lines, discountPercent: 2000, billing: "fixed" };
  company.as("manager", "pipeline.saveQuote", quote);
  company.as("manager", "pipeline.askForDiscount", { id: deal.id, reason: "Big customer" });
  const [request]: { id: string }[] = company.as("owner", "approvals.requests");
  const id = request?.id ?? "";

  company.as("owner", "base.setModule", { id: "pipeline", on: false });
  assert.match(read(company, "owner", id).whyNot ?? "", /Turn on Pipeline/);
  assert.throws(() => decide(company, "owner", id), refusal("forbidden"));
  company.as("owner", "base.setModule", { id: "pipeline", on: true });
  decide(company, "owner", id);
});
