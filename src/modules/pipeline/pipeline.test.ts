import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { refusal, type TestCompany, testCompany } from "../../../tests/support.ts";
import { totalOf } from "./rules.ts";
import type { Deal } from "./schema.ts";

const LINES = [
  { description: "Panel", quantity: 300, unitCents: 1999, taxable: true },
  { description: "Labor", quantity: 150, unitCents: 9500, taxable: false },
];

function read(company: TestCompany, id: string) {
  const result: { deal: Deal; sendStep: string; review: string } = company.as(
    "owner",
    "pipeline.deal",
    { id },
  );
  return result;
}

const versionOf = (company: TestCompany, id: string) => read(company, id).deal.version;

function addDeal(company: TestCompany): string {
  const input = {
    title: "New lights",
    customerId: company.customerId,
    ownerId: company.owner.personId,
  };
  const { id }: { id: string } = company.as("manager", "pipeline.addDeal", input);
  return id;
}

function saveQuote(company: TestCompany, id: string, changes: object = {}): void {
  const quote = { lines: LINES, discountPercent: 0, billing: "fixed", ...changes };
  company.as("manager", "pipeline.saveQuote", { id, version: versionOf(company, id), ...quote });
}

function send(company: TestCompany, id: string, role: "owner" | "manager" = "manager"): void {
  company.as(role, "pipeline.sendQuote", { id, version: versionOf(company, id) });
}

function win(company: TestCompany, id: string): string {
  const input = { id, version: versionOf(company, id) };
  const { jobId }: { jobId: string } = company.as("manager", "pipeline.winDeal", input);
  return jobId;
}

function wonDeal(company: TestCompany) {
  const id = addDeal(company);
  saveQuote(company, id);
  send(company, id);
  return { id, jobId: win(company, id) };
}

function requestId(company: TestCompany): string {
  const requests: { id: string; state: string }[] = company.as("owner", "approvals.requests");
  return requests.find(({ state }) => state === "waiting")?.id ?? "none";
}

describe("a quote", () => {
  test("adds up to the cent, with the discount as its own lines", () => {
    const quote = { lines: LINES, discountPercent: 1000, taxPercent: 800 };
    // 59.97 taxed and 142.50 untaxed, less 6.00 and 14.25, plus 8% of 53.97.
    assert.deepEqual(totalOf(quote), { subtotalCents: 18222, taxCents: 432, totalCents: 18654 });
  });

  test("keeps the sender, the currency and the terms once it is sent, until it is changed", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id);
    send(company, id);
    const before = read(company, id).deal;
    assert.equal(before.fromName, "Test Company");
    const start: { company: object } = company.as("owner", "base.start");
    const moved = { name: "Renamed Trading", currency: "EUR", taxName: "VAT" };
    company.as("owner", "base.saveCompany", { ...start.company, ...moved });
    const values = { discountLimit: 1000, quoteDays: 30, quoteTerms: "New terms" };
    company.as("owner", "base.saveModuleSettings", { id: "pipeline", values });
    assert.deepEqual(read(company, id).deal, before);
    const board: { currency: string }[] = company.as("manager", "pipeline.board");
    assert.equal(board[0]?.currency, "USD");
    saveQuote(company, id);
    const { fromName, currency, taxName, terms } = read(company, id).deal;
    assert.deepEqual(
      [fromName, currency, taxName, terms],
      ["Renamed Trading", "EUR", "VAT", "New terms"],
    );
  });

  test("a different expiry, terms or recipient needs another look even at the same price", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id);
    const press = (review: string) =>
      company.as("owner", "pipeline.sendQuote", { id, version: 2, review });
    const first = read(company, id).review;
    const values = { discountLimit: 1000, quoteDays: 20, quoteTerms: "New terms" };
    company.as("owner", "base.saveModuleSettings", { id: "pipeline", values });
    assert.throws(() => press(first), /review it again/);
    const second = read(company, id).review;
    company.as("manager", "base.editCustomer", {
      id: company.customerId,
      version: 1,
      name: "Changed",
    });
    assert.throws(() => press(second), /review it again/);
    assert.equal(read(company, id).deal.stage, "new");
    press(read(company, id).review);
    assert.equal(read(company, id).deal.toName, "Changed");
  });

  test("cannot be sent without lines, or twice", () => {
    const company = testCompany();
    const id = addDeal(company);
    assert.throws(() => send(company, id), refusal("conflict"));
    saveQuote(company, id);
    send(company, id);
    assert.throws(() => send(company, id), refusal("conflict"));
  });

  test("gets a number and a last day when it is sent, and keeps the number", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id);
    send(company, id);
    const sent = read(company, id).deal;
    assert.equal(sent.quoteNumber, "Q-1001");
    assert.equal(sent.validUntil, "2026-04-09");
    saveQuote(company, id, { discountPercent: 500 });
    assert.equal(read(company, id).deal.stage, "new");
    send(company, id);
    assert.equal(read(company, id).deal.quoteNumber, "Q-1001");
  });
});

describe("a discount over the limit", () => {
  const big = { discountPercent: 1500 };

  test("waits for a yes when a manager gives it", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    assert.throws(() => send(company, id), refusal("conflict"));
    company.as("manager", "pipeline.askForDiscount", { id, reason: "Big customer" });
    assert.throws(() => send(company, id), refusal("conflict"));
    company.as("owner", "approvals.decide", { id: requestId(company), approve: true });
    assert.equal(read(company, id).deal.discountState, "approved");
    send(company, id);
    assert.equal(read(company, id).deal.stage, "quoted");
  });

  test("shows the one who decides how the discount and the total go together", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    company.as("manager", "pipeline.askForDiscount", { id, reason: "Big customer" });
    const { request }: { request: { amountCents: number; sums: { cents: number }[] } } = company.as(
      "owner",
      "approvals.request",
      { id: requestId(company) },
    );
    const parts = request.sums.map(({ cents }) => cents);
    const total = parts.pop();
    assert.equal(
      parts.reduce((all, cents) => all + cents, 0),
      total,
    );
    assert.equal(parts[1], -request.amountCents);
    assert.equal(total, totalOf(read(company, id).deal).totalCents);
  });

  test("needs a new yes after the quote changes", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    company.as("manager", "pipeline.askForDiscount", { id, reason: "Big customer" });
    saveQuote(company, id, { discountPercent: 2000 });
    assert.equal(requestId(company), "none");
    assert.throws(() => send(company, id), refusal("conflict"));
  });

  test("can be sent by an owner without asking", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    send(company, id, "owner");
    assert.equal(read(company, id).deal.stage, "quoted");
  });

  test("can only be sent by an owner while Approvals is off", () => {
    const company = testCompany({ on: ["pipeline"] });
    const id = addDeal(company);
    saveQuote(company, id, big);
    const ask = { id, reason: "Big customer" };
    assert.throws(() => company.as("manager", "pipeline.askForDiscount", ask), refusal("conflict"));
    assert.throws(() => send(company, id), refusal("conflict"));
    send(company, id, "owner");
  });

  test("that still waits when Approvals goes off is on Today for who can act", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    company.as("manager", "pipeline.askForDiscount", { id, reason: "Big customer" });
    const told = (role: "owner" | "manager" | "field") => {
      const today: { attention: { ref: string; text: string }[] } = company.as(role, "base.today");
      return today.attention.filter(({ ref }) => ref === `pipeline/${id}`).map(({ text }) => text);
    };
    assert.deepEqual(told("owner"), []);

    company.as("owner", "base.setModule", { id: "approvals", on: false });
    const waits = "Discount is waiting, and Approvals is off.";
    assert.deepEqual(told("owner"), [`${waits} Send the quote or lower it`]);
    // Olive looks after this deal, so the manager is not told until it is hers.
    assert.deepEqual(told("manager"), []);
    assert.deepEqual(told("field"), []);

    const people: { id: string; role: string }[] = company.as("owner", "base.people");
    const ownerId = people.find(({ role }) => role === "manager")?.id;
    const { title, customerId, version } = read(company, id).deal;
    company.as("owner", "pipeline.editDeal", { id, version, title, customerId, ownerId });
    assert.deepEqual(told("manager"), [`${waits} Lower it or ask an owner to send it`]);
    assert.equal(told("owner").length, 1);

    send(company, id, "owner");
    assert.deepEqual([told("owner"), told("manager")], [[], []]);
  });

  test("leaves no useless request when Approvals was off for a while", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id, big);
    company.as("manager", "pipeline.askForDiscount", { id, reason: "Big customer" });
    company.as("owner", "base.setModule", { id: "approvals", on: false });
    saveQuote(company, id);
    company.as("owner", "base.setModule", { id: "approvals", on: true });
    assert.equal(requestId(company), "none");
  });
});

describe("a closed deal", () => {
  test("makes one job when it is won", () => {
    const company = testCompany();
    const { id, jobId } = wonDeal(company);
    const { job }: { job: { title: string; sourceRef: string } } = company.as("field", "base.job", {
      id: jobId,
    });
    assert.deepEqual([job.title, job.sourceRef], ["New lights", `pipeline/${id}`]);
    assert.throws(() => win(company, id), refusal("conflict"));
  });

  test("cannot be won before the quote is sent", () => {
    const company = testCompany();
    const id = addDeal(company);
    saveQuote(company, id);
    assert.throws(() => win(company, id), refusal("conflict"));
  });

  test("cannot be changed until it is reopened with a reason", () => {
    const company = testCompany();
    const { id, jobId } = wonDeal(company);
    assert.throws(() => saveQuote(company, id), refusal("conflict"));
    assert.throws(() => company.as("manager", "pipeline.reopenDeal", { id }), refusal("invalid"));
    company.as("manager", "pipeline.reopenDeal", { id, reason: "They want more lights" });
    const cancelled: { job: { state: string } } = company.as("owner", "base.job", { id: jobId });
    assert.equal(cancelled.job.state, "cancelled");
    assert.equal(win(company, id), jobId);
    const opened: { job: { state: string } } = company.as("owner", "base.job", { id: jobId });
    assert.equal(opened.job.state, "open");
  });

  test("keeps the way it is billed, on the job and when it is reopened", () => {
    const company = testCompany();
    const { id, jobId } = wonDeal(company);
    const job = { id: jobId, version: 1, title: "New lights", customerId: company.customerId };
    const edit = (billing: string) => company.as("manager", "base.editJob", { ...job, billing });
    assert.throws(() => edit("actual"), refusal("conflict"));
    edit("fixed");
    company.as("manager", "pipeline.reopenDeal", { id, reason: "They want more lights" });
    assert.throws(() => saveQuote(company, id, { billing: "actual" }), refusal("conflict"));
    saveQuote(company, id, { discountPercent: 500 });
  });

  test("keeps its customer once it has a job, because the job is theirs", () => {
    const company = testCompany();
    const { id, jobId } = wonDeal(company);
    const other: { id: string } = company.as("owner", "base.addCustomer", { name: "Second" });
    company.as("manager", "pipeline.reopenDeal", { id, reason: "They want more lights" });
    saveQuote(company, id, { discountPercent: 500 });
    const edit = (customerId: string) => {
      const { title, ownerId, version } = read(company, id).deal;
      const deal = { id, version, title: `${title} and dimmers`, ownerId, customerId };
      company.as("manager", "pipeline.editDeal", deal);
    };
    assert.throws(() => edit(other.id), refusal("conflict"));
    edit(company.customerId);
    send(company, id);
    win(company, id);
    const { job }: { job: { customerId: string } } = company.as("owner", "base.job", { id: jobId });
    assert.equal(job.customerId, read(company, id).deal.customerId);
  });

  test("keeps its notes in the office, away from the crew", () => {
    const company = testCompany();
    const input = { title: "Lights", customerId: company.customerId, notes: "Would pay 3,000" };
    const { id }: { id: string } = company.as("manager", "pipeline.addDeal", {
      ...input,
      ownerId: company.owner.personId,
    });
    saveQuote(company, id);
    send(company, id);
    const job = company.as("field", "base.job", { id: win(company, id) });
    assert.doesNotMatch(JSON.stringify(job), /3,000/);
    assert.equal(read(company, id).deal.notes, "Would pay 3,000");
  });

  test("tells its story in the history", () => {
    const company = testCompany();
    const { id } = wonDeal(company);
    const history: { text: string }[] = company.as("owner", "base.history", {
      ref: `pipeline/${id}`,
    });
    assert.deepEqual(history.map(({ text }) => text).reverse(), [
      "Added the deal",
      "Saved the quote: $207.27",
      "Marked Q-1001 as sent, valid until Apr 9, 2026",
      "Marked the deal as won",
    ]);
  });
});

test("the customer page says when a deal has no quote yet, instead of zero", () => {
  const company = testCompany();
  const id = addDeal(company);
  const shown = () => {
    const page: {
      related: {
        moduleId: string;
        value: { records: { amountCents?: number; note?: string }[] };
      }[];
    } = company.as("manager", "base.customer", { id: company.customerId });
    const [deal] =
      page.related.find(({ moduleId }) => moduleId === "pipeline")?.value.records ?? [];
    return [deal?.amountCents, deal?.note];
  };
  assert.deepEqual(shown(), [undefined, "No quote yet"]);
  saveQuote(company, id);
  assert.deepEqual(shown(), [totalOf(read(company, id).deal).totalCents, undefined]);
});

test("a quote that runs out soon asks for a call", () => {
  const company = testCompany();
  const id = addDeal(company);
  saveQuote(company, id);
  send(company, id);
  const attention = () => {
    const today: { attention: { text: string }[] } = company.as("owner", "base.today");
    return today.attention.map(({ text }) => text);
  };
  assert.deepEqual(attention(), []);
  company.wait(28);
  assert.deepEqual(attention(), ["Quote expires in 2 days. Call the customer"]);
  company.wait(3);
  assert.deepEqual(attention(), ["Quote expired yesterday. Call the customer"]);
});

describe("the one who looks after a deal", () => {
  interface Listed {
    id: string;
    name: string;
    role: string;
    version: number;
  }
  const personWith = (company: TestCompany, role: string): Listed => {
    const people: Listed[] = company.as("owner", "base.people");
    const person = people.find((one) => one.role === role);
    assert.ok(person);
    return person;
  };
  const attention = (company: TestCompany, role: "owner" | "manager" | "field" = "owner") => {
    const today: { attention: { ref: string; text: string; detail?: string }[] } = company.as(
      role,
      "base.today",
    );
    return today.attention.filter(({ ref }) => ref.startsWith("pipeline/"));
  };

  /** A sent quote of the office manager, who then gets another role or no access. */
  function without(changes: object) {
    const company = testCompany();
    const manager = personWith(company, "manager");
    const id = addDeal(company);
    const { title, customerId, version } = read(company, id).deal;
    const deal = { id, version, title, customerId, ownerId: manager.id };
    company.as("owner", "pipeline.editDeal", deal);
    saveQuote(company, id);
    send(company, id);
    assert.deepEqual(attention(company), []);
    company.as("owner", "base.editPerson", { ...manager, active: true, ...changes });
    return { company, id, name: manager.name };
  }

  for (const [what, changes] of Object.entries({
    leaves: { active: false },
    "becomes a field worker": { role: "field" },
  })) {
    test(`is missed on Today when that person ${what}`, () => {
      const { company, id, name } = without(changes);
      const text = `${name} can no longer open deals. Assign this one to someone else`;
      const found = attention(company).map((one) => [one.ref, one.text, one.detail]);
      assert.deepEqual(found, [[`pipeline/${id}`, text, "New lights"]]);
      const { title, customerId, version } = read(company, id).deal;
      const deal = { id, version, title, customerId, ownerId: company.owner.personId };
      company.as("owner", "pipeline.editDeal", deal);
      assert.deepEqual(attention(company), []);
      company.wait(31);
      assert.equal(attention(company)[0]?.text, "Quote expired yesterday. Call the customer");
    });
  }

  test("is only missed while the deal is open", () => {
    const { company, id } = without({ active: false });
    company.as("owner", "pipeline.winDeal", { id, version: versionOf(company, id) });
    assert.deepEqual(attention(company), []);
  });

  test("has to be someone who can open deals", () => {
    const company = testCompany();
    const field = personWith(company, "field");
    const input = { title: "New lights", customerId: company.customerId, ownerId: field.id };
    assert.throws(() => company.as("manager", "pipeline.addDeal", input), refusal("invalid"));
    const id = addDeal(company);
    const change = { ...input, id, version: versionOf(company, id) };
    assert.throws(() => company.as("manager", "pipeline.editDeal", change), refusal("invalid"));
    const offered: { id: string }[] = company.as("manager", "pipeline.caretakers");
    const names = [personWith(company, "manager").id, company.owner.personId];
    assert.deepEqual(offered.map((one) => one.id).sort(), names.sort());
  });
});
