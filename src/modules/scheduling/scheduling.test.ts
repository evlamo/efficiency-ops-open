import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  allModules,
  BY_ME,
  changedMeanwhile,
  NOT_HERE,
  NOT_HERE_TO_CHANGE,
  sampleAt,
  storages,
  type TestCompany,
  testCompany,
} from "../../../tests/support.ts";
import { type AnyModule, defineModule, defineSchema } from "../../core/contract.ts";
import { addDays } from "../../core/days.ts";
import { day, ref } from "../../core/fields.ts";
import { Refusal } from "../../core/refusal.ts";
import type { Role } from "../../core/roles.ts";
import { overlaps, type Slot, spanOf } from "./rules.ts";
import type { Visit } from "./schema.ts";

const NEW_YORK = "America/New_York";
const TODAY = "2026-03-10";
const TOMORROW = "2026-03-11";
const SKIPPED = "Clocks move ahead that night, so this time does not exist. Pick another.";
const TOO_LONG = "A visit cannot be longer than 16 hours. Check the times.";

const slot = (day: string, start: string, end: string): Slot => ({ day, start, end });

/** A company with one open job, a second field worker, and short ways to do things. */
function setUp(options: Parameters<typeof testCompany>[0] = {}) {
  const company = testCompany(options);
  const { as } = company;
  const people: { id: string; label: string }[] = as("owner", "base.choices", { kind: "people" });
  const finn = people.find(({ label }) => label === "Finn Field")?.id ?? "";
  const gwen: { id: string } = as("owner", "base.addPerson", {
    name: "Gwen Green",
    email: "gwen@example.com",
    role: "field",
  });

  const addJob = (title = "Fix the lights"): string => {
    const job: { id: string } = as("manager", "base.addJob", {
      title,
      customerId: company.customerId,
      billing: "actual",
      notes: "Ladder is on site.",
    });
    return job.id;
  };
  const jobId = addJob();

  const book = (day: string, start: string, end: string, changes: object = {}): string => {
    const input = { jobId, personId: finn, day, start, end, ...changes };
    const visit: { id: string } = as("manager", "scheduling.book", input);
    return visit.id;
  };
  const read = (id: string, role: Role = "manager"): Visit & { personName: string } =>
    as(role, "scheduling.visit", { id });
  const act = (action: string, id: string, input: object = {}, role: Role = "manager"): void => {
    as(role, `scheduling.${action}`, { id, version: read(id).version, ...input });
  };
  const move = (id: string, changes: object = {}): void => {
    const { personId, day, start, end, note } = read(id);
    act("move", id, { personId, day, start, end, note, ...changes });
  };
  const waiting = (): string[] => {
    const jobs: { id: string }[] = as("manager", "scheduling.waiting");
    return jobs.map(({ id }) => id);
  };
  const history = (ref: string): string[] => {
    const lines: { text: string }[] = as("owner", "base.history", { ref });
    return lines.map(({ text }) => text).reverse();
  };
  const setJobState = (state: string): void => {
    as("manager", "base.setJobState", { id: jobId, state });
  };
  const removeAccess = (personId: string, name: string, email: string): void => {
    const person = { id: personId, version: 1, name, email, role: "field", active: false };
    as("owner", "base.editPerson", person);
  };
  return {
    ...company,
    finn,
    gwen: gwen.id,
    jobId,
    addJob,
    book,
    read,
    act,
    move,
    waiting,
    history,
    setJobState,
    removeAccess,
  };
}

const everything = ({ storage }: TestCompany) =>
  JSON.stringify([
    storage.list("acme", "scheduling_visits"),
    storage.list("acme", "base_history"),
    storage.list("acme", "base_jobs"),
  ]);

/** Checks the kind and the exact words, and that a "no" leaves no trace. */
function refused(
  company: TestCompany,
  work: () => unknown,
  kind: string,
  words: string | Record<string, string>,
): void {
  const before = everything(company);
  assert.throws(work, (error) => {
    assert.ok(error instanceof Refusal, String(error));
    assert.equal(error.kind, kind);
    if (typeof words === "string") assert.equal(error.message, words);
    else {
      assert.equal(error.message, "Some fields need another look.");
      assert.deepEqual(error.fields, words);
    }
    return true;
  });
  assert.equal(everything(company), before);
}

const BUSY =
  "Finn Field is already booked from 9:00 AM to 12:00 PM on Tue, Mar 10 (J-101 Fix the lights). " +
  "Pick another time or person.";
const NOT_OPEN = "This job is not open. Reopen it before booking a visit.";
const NO_ACCESS = "This person no longer has access. Pick someone else.";
const FINISHED = "This visit is finished. Reopen it first.";
const CANCELLED = "This visit was canceled. Book a new one.";

for (const [name, open] of Object.entries(storages)) {
  describe(`booking, with ${name} storage`, () => {
    test("is refused when the person is busy, and names the visit in the way", () => {
      const company = setUp({ storage: open() });
      company.book(TODAY, "09:00", "12:00");
      const taken = [
        ["09:00", "12:00"],
        ["10:00", "11:00"],
        ["08:00", "13:00"],
        ["11:00", "14:00"],
        ["11:59", "14:00"],
        ["07:00", "09:01"],
      ] as const;
      for (const [start, end] of taken) {
        refused(company, () => company.book(TODAY, start, end), "conflict", BUSY);
      }
    });

    test("may touch end to end, and may be at the same time for someone else", () => {
      const company = setUp({ storage: open() });
      company.book(TODAY, "09:00", "12:00");
      company.book(TODAY, "12:00", "13:00");
      company.book(TODAY, "07:00", "09:00");
      company.book(TODAY, "09:00", "12:00", { personId: company.gwen });
    });

    test("finds a clash across midnight, whichever is booked first", () => {
      const nightFirst = setUp({ storage: open() });
      nightFirst.book(TODAY, "22:00", "02:00");
      assert.throws(
        () => nightFirst.book(TOMORROW, "01:00", "03:00"),
        /from 10:00 PM to 2:00 AM on Tue, Mar 10/,
      );
      nightFirst.book(TOMORROW, "02:00", "03:00");

      const nightSecond = setUp({ storage: open() });
      nightSecond.book(TOMORROW, "01:00", "03:00");
      assert.throws(() => nightSecond.book(TODAY, "22:00", "02:00"), /on Wed, Mar 11/);
      nightSecond.book(TODAY, "22:00", "01:00");
    });
  });
}

describe("booking", () => {
  test("follows the clock when it changes", () => {
    const spring = setUp();
    refused(spring, () => spring.book("2027-03-14", "02:30", "05:00"), "invalid", {
      start: SKIPPED,
    });
    refused(spring, () => spring.book("2027-03-13", "22:00", "02:30"), "invalid", { end: SKIPPED });
    spring.book("2027-03-13", "22:00", "06:00");
    assert.throws(() => spring.book("2027-03-14", "05:30", "08:00"), /already booked/);
    spring.book("2027-03-14", "06:00", "08:00");

    const autumn = setUp();
    autumn.book("2026-10-31", "22:00", "01:30");
    assert.throws(() => autumn.book("2026-11-01", "01:29", "03:00"), /already booked/);
    autumn.book("2026-11-01", "01:30", "03:00");
  });

  test("uses the company's time zone for what today is", () => {
    const company = setUp();
    company.wait(0.5);
    // 10:00 PM in New York, already tomorrow in UTC.
    company.book(TODAY, "22:30", "23:30");
  });

  test("takes no year typed as 26", () => {
    const company = setUp();
    refused(company, () => company.book("0026-03-11", "09:00", "10:00"), "invalid", {
      day: "Mar 11, 0026. Did you mean 2026?",
    });
  });

  test("puts every wrong field next to its message", () => {
    const company = setUp();
    refused(company, () => company.book("2026-03-09", "09:00", "17:00"), "invalid", {
      day: "Pick today or a later day.",
    });
    refused(company, () => company.book(TODAY, "09:00", "09:00"), "invalid", {
      end: "The end time must be different from the start time.",
    });
    refused(company, () => company.book(TODAY, "06:00", "22:01"), "invalid", { end: TOO_LONG });
    refused(company, () => company.book("", "", "", { jobId: "", personId: "" }), "invalid", {
      jobId: "Pick one.",
      personId: "Pick one.",
      day: "This is required.",
      start: "This is required.",
      end: "This is required.",
    });
    company.removeAccess(company.finn, "Finn Field", "field@example.com");
    refused(company, () => company.book("2026-03-09", "09:00", "17:00"), "invalid", {
      day: "Pick today or a later day.",
      personId: NO_ACCESS,
    });
  });

  test("needs an open job and people that exist", () => {
    const company = setUp();
    for (const wrong of [{ jobId: "nope" }, { personId: "nope" }]) {
      refused(
        company,
        () => company.book(TODAY, "09:00", "10:00", wrong),
        "missing",
        NOT_HERE_TO_CHANGE,
      );
    }
    for (const state of ["done", "cancelled"]) {
      company.setJobState(state);
      refused(company, () => company.book(TODAY, "09:00", "10:00"), "conflict", NOT_OPEN);
    }
    company.setJobState("open");
    company.book(TODAY, "09:00", "10:00");
  });

  test("happens once when the same request is sent twice", () => {
    const company = setUp();
    const { jobId, finn: personId } = company;
    const input = { jobId, personId, day: TODAY, start: "09:00", end: "10:00" };
    const first = company.as("manager", "scheduling.book", input, "key-1");
    assert.deepEqual(company.as("manager", "scheduling.book", input, "key-1"), first);
    assert.equal(company.storage.list("acme", "scheduling_visits").length, 1);
  });
});

describe("moving a visit", () => {
  test("does not stand in its own way", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.move(id);
    company.move(id, { start: "10:00", end: "13:00" });
    company.move(id, { day: TOMORROW, note: "Gate code 1234" });
    const { day, start, end, note } = company.read(id);
    assert.deepEqual([day, start, end, note], [TOMORROW, "10:00", "13:00", "Gate code 1234"]);
  });

  test("frees the old time and takes the new one", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.move(id, { start: "13:00", end: "15:00" });
    company.book(TODAY, "09:00", "12:00");
    assert.throws(() => company.book(TODAY, "14:00", "16:00"), /already booked/);
  });

  test("is refused onto another visit, by time or by person", () => {
    const company = setUp();
    company.book(TODAY, "09:00", "12:00");
    const later = company.book(TODAY, "13:00", "15:00");
    const gwens = company.book(TODAY, "10:00", "11:00", { personId: company.gwen });
    refused(company, () => company.move(later, { start: "11:00" }), "conflict", BUSY);
    refused(company, () => company.move(gwens, { personId: company.finn }), "conflict", BUSY);
    const night = company.book(TODAY, "22:00", "23:00");
    company.book(TOMORROW, "01:00", "03:00");
    assert.throws(() => company.move(night, { end: "01:01" }), /already booked/);
    company.move(night, { end: "01:00" });
  });

  test("is refused when someone else moved it first", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    const { version, personId } = company.read(id);
    const plan = { id, version, personId, day: TODAY, end: "18:00" };
    company.as("owner", "scheduling.move", { ...plan, start: "16:00" });
    refused(
      company,
      () => company.as("manager", "scheduling.move", { ...plan, start: "17:00" }),
      "conflict",
      changedMeanwhile(
        "Olive Owner: Moved from Finn Field, Tue, Mar 10, 9:00 AM to 12:00 PM " +
          "to Finn Field, Tue, Mar 10, 4:00 PM to 6:00 PM",
      ),
    );
  });

  test("follows the same rules as booking", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    refused(company, () => company.move(id, { day: "2026-03-09" }), "invalid", {
      day: "Pick today or a later day.",
    });
    company.setJobState("done");
    refused(company, () => company.move(id, { day: TOMORROW }), "conflict", NOT_OPEN);
    company.setJobState("open");
    company.removeAccess(company.finn, "Finn Field", "field@example.com");
    refused(company, () => company.move(id, { day: TOMORROW }), "invalid", {
      personId: NO_ACCESS,
    });
    company.move(id, { personId: company.gwen });
    assert.equal(company.read(id).personName, "Gwen Green");
  });

  test("still works for an old visit that never happened", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.wait(3);
    refused(company, () => company.move(id), "invalid", { day: "Pick today or a later day." });
    company.move(id, { day: "2026-03-13" });
    company.wait(3);
    company.act("cancel", id, { reason: "They were away" });
  });
});

describe("closing a visit", () => {
  test("by cancelling needs a reason, keeps the visit and frees the time", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    refused(company, () => company.act("cancel", id), "invalid", { reason: "This is required." });
    company.act("cancel", id, { reason: "They are away" });
    const { state, reason } = company.read(id);
    assert.deepEqual([state, reason], ["cancelled", "They are away"]);
    company.book(TODAY, "09:00", "12:00");

    refused(company, () => company.move(id), "conflict", CANCELLED);
    refused(company, () => company.act("finish", id), "conflict", CANCELLED);
    refused(company, () => company.act("cancel", id, { reason: "x" }), "conflict", CANCELLED);
    refused(
      company,
      () => company.act("reopen", id, { reason: "x" }),
      "conflict",
      "Only a finished visit can be reopened.",
    );
  });

  test("by finishing keeps the time taken, also after it is reopened", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.act("finish", id, {}, "field");
    refused(company, () => company.book(TODAY, "10:00", "11:00"), "conflict", BUSY);
    refused(company, () => company.move(id), "conflict", FINISHED);
    refused(company, () => company.act("finish", id), "conflict", FINISHED);
    refused(company, () => company.act("cancel", id, { reason: "x" }), "conflict", FINISHED);

    refused(company, () => company.act("reopen", id), "invalid", { reason: "This is required." });
    company.act("reopen", id, { reason: "Not done yet" });
    assert.equal(company.read(id).state, "booked");
    refused(company, () => company.book(TODAY, "10:00", "11:00"), "conflict", BUSY);
  });

  test("cannot be done before its day", () => {
    const company = setUp();
    const id = company.book(TOMORROW, "09:00", "12:00");
    const words = "This visit is on Wed, Mar 11. Move it to today first.";
    refused(company, () => company.act("finish", id), "conflict", words);
    company.wait(1);
    company.act("finish", id);
  });

  test("cannot be undone while the job is not open or the visit is still booked", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    const words = "Only a finished visit can be reopened.";
    refused(company, () => company.act("reopen", id, { reason: "x" }), "conflict", words);
    company.setJobState("done");
    company.act("finish", id);
    refused(company, () => company.act("reopen", id, { reason: "x" }), "conflict", NOT_OPEN);
  });

  test("is refused when the visit changed in the meantime", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.move(id, { end: "11:00" });
    const moved = changedMeanwhile(
      BY_ME +
        "Moved from Finn Field, Tue, Mar 10, 9:00 AM to 12:00 PM " +
        "to Finn Field, Tue, Mar 10, 9:00 AM to 11:00 AM",
    );
    const stale = { version: 1, reason: "x" };
    refused(company, () => company.act("cancel", id, stale), "conflict", moved);
    refused(company, () => company.act("finish", id, stale), "conflict", moved);
    company.act("finish", id);
    const finished = changedMeanwhile(
      `${BY_ME}Finished a visit (Finn Field, Tue, Mar 10, 9:00 AM to 11:00 AM)`,
    );
    refused(company, () => company.act("reopen", id, stale), "conflict", finished);
  });

  test("tells its story on the visit and on the job", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.move(id, { personId: company.gwen, start: "10:00" });
    company.move(id, { note: "Gate code 1234" });
    company.act("finish", id);
    company.act("reopen", id, { reason: "One lamp is left" });
    company.act("cancel", id, { reason: "They fixed it" });
    const story = [
      "Booked Finn Field for Tue, Mar 10, 9:00 AM to 12:00 PM",
      "Moved from Finn Field, Tue, Mar 10, 9:00 AM to 12:00 PM to Gwen Green, Tue, Mar 10, 10:00 AM to 12:00 PM",
      "Changed the note for Gwen Green, Tue, Mar 10, 10:00 AM to 12:00 PM",
      "Finished a visit (Gwen Green, Tue, Mar 10, 10:00 AM to 12:00 PM)",
      "Reopened a visit (Gwen Green, Tue, Mar 10, 10:00 AM to 12:00 PM): One lamp is left",
      "Canceled a visit (Gwen Green, Tue, Mar 10, 10:00 AM to 12:00 PM): They fixed it",
    ];
    assert.deepEqual(company.history(`scheduling/${id}`), story);
    assert.deepEqual(company.history(`jobs/${company.jobId}`).slice(1), story);
  });
});

test("a long random day never puts a person in two places, and never refuses without cause", () => {
  // A small fixed generator, so a failure can be repeated.
  let seed = 7;
  const pick = (count: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % count;
  };
  const time = () =>
    `${String(pick(24)).padStart(2, "0")}:${["00", "15", "30", "45"][pick(4)] ?? "00"}`;
  const company = setUp();
  const ids: string[] = [];
  const list = () => company.storage.list("acme", "scheduling_visits") as unknown as Visit[];
  const busyMinutes = (visit: Slot) => {
    const { start, end } = spanOf(visit, NEW_YORK);
    return Array.from({ length: (end - start) / 60_000 }, (_, index) => start / 60_000 + index);
  };
  let clashes = 0;

  for (let round = 0; round < 400; round += 1) {
    const id = ids[pick(Math.max(ids.length, 1))];
    const personId = pick(2) === 0 ? company.finn : company.gwen;
    // Around the night in autumn when the clocks go back.
    const wanted = { personId, ...slot(addDays("2026-10-30", pick(4)), time(), time()) };
    const moving = id !== undefined && pick(3) === 0 ? id : undefined;
    try {
      if (id && pick(6) === 0) company.act("cancel", id, { reason: "x" });
      else if (moving) company.move(moving, wanted);
      else ids.push(company.book(wanted.day, wanted.start, wanted.end, { personId }));
    } catch (error) {
      assert.ok(error instanceof Refusal);
      if (!error.message.includes("already booked")) continue;
      clashes += 1;
      const taken = new Set(
        list()
          .filter((visit) => visit.personId === personId && visit.state !== "cancelled")
          .filter((visit) => visit.id !== moving)
          .flatMap(busyMinutes),
      );
      assert.ok(busyMinutes(wanted).some((minute) => taken.has(minute)));
    }
    for (const person of [company.finn, company.gwen]) {
      const minutes = list()
        .filter((visit) => visit.personId === person && visit.state !== "cancelled")
        .flatMap(busyMinutes);
      assert.equal(new Set(minutes).size, minutes.length, `round ${round}`);
    }
  }
  assert.ok(ids.length > 20 && clashes > 20, `${ids.length} booked, ${clashes} clashes`);
});

describe("what people see", () => {
  interface Seen {
    id: string;
    personName: string;
  }
  const idsOf = (visits: { id: string }[]) => visits.map(({ id }) => id);
  const myDay = (company: TestCompany, day: string, role: Role = "field") => {
    const result: { visits: Seen[]; next: Seen | null } = company.as(role, "scheduling.myDay", {
      day,
    });
    return result;
  };

  test("a job waits for a date until it has a visit that counts", () => {
    const company = setUp();
    const second = company.addJob("Hang the sign");
    assert.deepEqual(company.waiting(), [company.jobId, second]);
    const id = company.book(TODAY, "09:00", "12:00");
    assert.deepEqual(company.waiting(), [second]);
    company.act("cancel", id, { reason: "x" });
    assert.deepEqual(company.waiting(), [company.jobId, second]);
    const again = company.book(TODAY, "09:00", "12:00");
    company.act("finish", again);
    assert.deepEqual(company.waiting(), [second]);
    company.as("manager", "base.setJobState", { id: second, state: "done" });
    assert.deepEqual(company.waiting(), []);
  });

  test("a week runs from Monday, with last night's work and without cancelled visits", () => {
    const company = setUp();
    const monday = "2026-03-16";
    const sunday = "2026-03-15";
    const night = company.book(sunday, "22:00", "02:00");
    company.book(sunday, "09:00", "12:00");
    company.book(sunday, "20:00", "00:00", { personId: company.gwen });
    const first = company.book(monday, "09:00", "12:00");
    const last = company.book("2026-03-22", "22:00", "02:00");
    company.book("2026-03-23", "09:00", "12:00");
    const cancelled = company.book("2026-03-18", "09:00", "12:00");
    company.act("cancel", cancelled, { reason: "x" });

    interface Week {
      monday: string;
      people: { name: string }[];
      visits: Seen[];
    }
    for (const someDay of [monday, "2026-03-19", "2026-03-22"]) {
      const week: Week = company.as("manager", "scheduling.week", { of: someDay });
      assert.equal(week.monday, monday);
      assert.deepEqual(idsOf(week.visits), [night, first, last]);
    }
  });

  test("a week lists active field workers, and anyone else with a visit", () => {
    const company = setUp();
    const names = () => {
      const week: { people: { name: string }[] } = company.as("manager", "scheduling.week", {
        of: TODAY,
      });
      return week.people.map(({ name }) => name);
    };
    assert.deepEqual(names(), ["Finn Field", "Gwen Green"]);
    company.removeAccess(company.gwen, "Gwen Green", "gwen@example.com");
    assert.deepEqual(names(), ["Finn Field"]);
    company.book(TODAY, "09:00", "10:00", { personId: company.owner.personId });
    company.book(TODAY, "09:00", "10:00");
    company.removeAccess(company.finn, "Finn Field", "field@example.com");
    assert.deepEqual(names(), ["Finn Field", "Olive Owner"]);
  });

  test("my day holds my visits that touch the day, and the next one", () => {
    const company = setUp();
    const night = company.book(TODAY, "22:00", "02:00");
    company.book(TODAY, "20:00", "00:00", { personId: company.gwen });
    const morning = company.book(TOMORROW, "09:00", "12:00", { note: "Gate code 1234" });
    const cancelled = company.book(TOMORROW, "13:00", "14:00");
    company.act("cancel", cancelled, { reason: "x" });
    const later = company.book("2026-03-14", "09:00", "12:00");

    assert.deepEqual(idsOf(myDay(company, TOMORROW).visits), [night, morning]);
    assert.equal(myDay(company, TOMORROW).next?.id, later);
    assert.deepEqual(idsOf(myDay(company, "2026-03-12").visits), []);
    assert.equal(myDay(company, "2026-03-14").next, null);
    assert.deepEqual(myDay(company, TOMORROW, "owner"), { visits: [], next: null });
  });

  test("a visit that ends at midnight is not on the next day", () => {
    const company = setUp();
    company.book(TODAY, "20:00", "00:00");
    assert.deepEqual(myDay(company, TOMORROW).visits, []);
  });

  test("a worker gets the address and the phone, but no prices and no office notes", () => {
    const company = setUp();
    company.as("manager", "base.editCustomer", {
      id: company.customerId,
      version: 1,
      name: "First Customer",
      phone: "555-0100",
      address: "1 Main Street",
      notes: "Pays late",
    });
    const id = company.book(TODAY, "09:00", "12:00", { note: "Gate code 1234" });
    for (const seen of [myDay(company, TODAY).visits[0], company.read(id, "field")]) {
      const text = JSON.stringify(seen);
      for (const part of ["1 Main Street", "555-0100", "Gate code 1234", "Ladder is on site."]) {
        assert.ok(text.includes(part), part);
      }
      assert.doesNotMatch(text, /Pays late|Cents/);
    }
  });

  test("a worker cannot reach someone else's visit, or plan at all", () => {
    const company = setUp();
    const hers = company.book(TODAY, "09:00", "12:00", { personId: company.gwen });
    const his = company.book(TODAY, "09:00", "12:00");
    refused(company, () => company.read(hers, "field"), "missing", NOT_HERE);
    refused(company, () => company.act("finish", hers, {}, "field"), "missing", NOT_HERE_TO_CHANGE);
    refused(
      company,
      () => company.as("field", "base.history", { ref: `scheduling/${hers}` }),
      "missing",
      NOT_HERE,
    );
    assert.equal(company.read(his, "field").id, his);

    const no = "Your role does not allow this.";
    const plan = { jobId: company.jobId, personId: company.finn, day: TODAY };
    for (const [operation, input] of [
      ["book", { ...plan, start: "13:00", end: "14:00" }],
      ["move", { ...plan, id: his, version: 1, start: "13:00", end: "14:00" }],
      ["cancel", { id: his, version: 1, reason: "x" }],
      ["reopen", { id: his, version: 1, reason: "x" }],
      ["week", { of: TODAY }],
      ["waiting", {}],
      ["personDay", { personId: company.finn, day: TODAY }],
    ] as const) {
      const work = () => company.as("field", `scheduling.${operation}`, input);
      refused(company, work, "forbidden", no);
    }
  });

  test("the form shows what a person already has that day", () => {
    const company = setUp();
    const night = company.book(TODAY, "22:00", "02:00");
    const morning = company.book(TOMORROW, "09:00", "12:00");
    company.book(TOMORROW, "13:00", "15:00", { personId: company.gwen });
    const day: Seen[] = company.as("manager", "scheduling.personDay", {
      personId: company.finn,
      day: TOMORROW,
    });
    assert.deepEqual(idsOf(day), [night, morning]);
  });
});

describe("what other modules and screens get", () => {
  interface Record {
    ref: string;
    title: string;
    state: string;
    tone: string;
    day: string;
  }
  interface Panel {
    moduleId: string;
    value: { records: Record[]; start?: { label: string; path: string } };
  }
  const panelOf = (panels: Panel[]) =>
    panels.find(({ moduleId }) => moduleId === "scheduling")?.value;
  const onJob = (company: TestCompany, jobId: string, role: Role = "manager") => {
    const { related }: { related: Panel[] } = company.as(role, "base.job", { id: jobId });
    return panelOf(related);
  };
  const onCustomer = (company: TestCompany) => {
    const { related }: { related: Panel[] } = company.as("manager", "base.customer", {
      id: company.customerId,
    });
    return panelOf(related);
  };
  const refs = (panel?: { records: Record[] }) => panel?.records.map(({ ref }) => ref);
  const today = (company: TestCompany, role: Role = "manager") => {
    const result: {
      attention: { moduleName: string; ref: string; text: string; detail: string; tone: string }[];
      figures: { moduleId: string; value: { label: string; value: number }[] }[];
    } = company.as(role, "base.today");
    return {
      attention: result.attention
        .filter(({ moduleName }) => moduleName === "Scheduling")
        .map(({ ref, text, detail, tone }) => [ref, text, detail, tone]),
      figures: result.figures
        .filter(({ moduleId }) => moduleId === "scheduling")
        .flatMap(({ value }) => value.map((figure) => [figure.label, figure.value])),
    };
  };

  /** Stands in for a module that uses visits, such as Time and billing. */
  const log = defineSchema({
    id: "log",
    name: "Log",
    summary: "Asks for visits.",
    order: 90,
    uses: [],
    permissions: { see: { label: "See", roles: ["owner", "manager", "field"] } },
    settings: {},
    tables: {},
  });
  const logModule: AnyModule = defineModule({
    schema: log,
    queries: {
      ask: log.query({
        permission: "see",
        input: { personId: ref("Who", "people"), day: day("Day") },
        run: (ctx, input) => ctx.links.scheduling?.visits(input.personId, input.day) ?? "off",
      }),
    },
    actions: {},
  });

  test("Today lists jobs without a date, for the office only", () => {
    const company = setUp();
    const second = company.addJob("Hang the sign");
    assert.deepEqual(today(company).attention, [
      [
        `scheduling/new?job=${company.jobId}`,
        "Fix the lights",
        "J-101 is not scheduled yet",
        "info",
      ],
      [`scheduling/new?job=${second}`, "Hang the sign", "J-102 is not scheduled yet", "info"],
    ]);
    assert.deepEqual(today(company, "field").attention, []);
    company.book(TODAY, "09:00", "12:00");
    assert.deepEqual(today(company).attention, [
      [`scheduling/new?job=${second}`, "Hang the sign", "J-102 is not scheduled yet", "info"],
    ]);
    company.book(TODAY, "12:00", "13:00", { jobId: second });
    assert.deepEqual(today(company).attention, []);
  });

  test("Today warns about visits that cannot go ahead as planned", () => {
    const company = setUp();
    const past = company.book(TODAY, "09:00", "12:00");
    const his = company.book(TOMORROW, "09:00", "12:00");
    const hers = company.book(TOMORROW, "09:00", "12:00", { personId: company.gwen });
    const done = company.book(TODAY, "13:00", "14:00");
    company.act("finish", done);
    company.wait(1);
    company.removeAccess(company.gwen, "Gwen Green", "gwen@example.com");
    const detail = (name: string) => `${name}, Wed, Mar 11, Fix the lights`;
    const gwenGone = [
      `scheduling/${hers}`,
      "Gwen Green no longer has access. Move or cancel this visit",
      detail("Gwen Green"),
      "warn",
    ];
    assert.deepEqual(today(company).attention, [gwenGone]);

    const text = "This job is not open. Cancel the visit or reopen the job";
    for (const state of ["done", "cancelled"]) {
      company.setJobState(state);
      assert.deepEqual(today(company).attention, [
        [`scheduling/${his}`, text, detail("Finn Field"), "warn"],
        [`scheduling/${hers}`, text, detail("Gwen Green"), "warn"],
      ]);
    }
    assert.deepEqual(today(company, "field").attention, []);
    assert.equal(company.read(past).state, "booked");
  });

  test("nobody can finish a visit of a cancelled job until the job is open again", () => {
    const company = setUp();
    const id = company.book(TODAY, "09:00", "12:00");
    company.setJobState("cancelled");
    const message =
      "This job was canceled, so its visit cannot be finished. The office can reopen the job.";
    for (const role of ["owner", "field"] as const) {
      assert.throws(() => company.act("finish", id, {}, role), { message });
    }
    assert.equal(company.read(id).state, "booked");
    company.setJobState("open");
    company.act("finish", id);
    assert.equal(company.read(id).state, "finished");
  });

  test("Today counts visits: all for the office, your own for a field worker", () => {
    const company = setUp();
    company.book("2026-03-10", "22:00", "02:00");
    company.wait(1);
    company.book(TOMORROW, "14:00", "15:00", { personId: company.gwen });
    const cancelled = company.book(TOMORROW, "16:00", "17:00");
    company.act("cancel", cancelled, { reason: "x" });
    assert.deepEqual(today(company).figures, [["Visits today", 2]]);
    assert.deepEqual(today(company, "field").figures, [["Your visits today", 1]]);
  });

  test("a job shows all its visits, newest first, and where to book one", () => {
    const company = setUp();
    const other = company.addJob("Hang the sign");
    const first = company.book(TODAY, "09:00", "12:00");
    const hers = company.book("2026-03-12", "09:00", "12:00", { personId: company.gwen });
    const cancelled = company.book(TOMORROW, "09:00", "12:00");
    company.act("cancel", cancelled, { reason: "x" });
    company.book(TODAY, "13:00", "14:00", { jobId: other });

    const panel = onJob(company, company.jobId);
    assert.deepEqual(
      refs(panel),
      [hers, cancelled, first].map((id) => `scheduling/${id}`),
    );
    assert.deepEqual(panel?.records[0], {
      ref: `scheduling/${hers}`,
      title: "Gwen Green, 9:00 AM to 12:00 PM",
      state: "Booked",
      tone: "info",
      day: "2026-03-12",
    });
    const path = `scheduling/new?job=${company.jobId}`;
    assert.deepEqual(panel?.start, { label: "Book a visit", path });

    const mine = onJob(company, company.jobId, "field");
    assert.deepEqual(
      refs(mine),
      [cancelled, first].map((id) => `scheduling/${id}`),
    );
    assert.equal(mine?.start, undefined);

    company.setJobState("done");
    assert.equal(onJob(company, company.jobId)?.start, undefined);
  });

  test("a customer shows what is still to come", () => {
    const company = setUp();
    company.book(TODAY, "09:00", "12:00");
    const done = company.book(TODAY, "13:00", "14:00");
    company.act("finish", done);
    const later = company.book("2026-03-13", "09:00", "12:00");
    const sooner = company.book("2026-03-12", "09:00", "12:00");
    const elsewhere: { id: string } = company.as("manager", "base.addCustomer", { name: "Other" });
    const job: { id: string } = company.as("manager", "base.addJob", {
      title: "Other job",
      customerId: elsewhere.id,
      billing: "actual",
    });
    company.book("2026-03-12", "13:00", "14:00", { jobId: job.id });
    company.wait(1);
    const finishedToday = company.book(TOMORROW, "13:00", "14:00");
    company.act("finish", finishedToday);
    const cancelled = company.book("2026-03-12", "15:00", "16:00");
    company.act("cancel", cancelled, { reason: "x" });
    assert.deepEqual(refs(onCustomer(company)), [`scheduling/${sooner}`, `scheduling/${later}`]);
  });

  test("another module gets a person's visits that start on a day, with real hours", () => {
    const company = setUp({ modules: [...allModules, logModule] });
    const { finn, gwen, jobId } = company;
    const ask = (personId: string, on: string, role: Role = "manager") =>
      company.as(role, "log.ask", { personId, day: on });
    const visit = (on: string, start: string, end: string, hours: number) => ({
      jobId,
      day: on,
      start,
      end,
      hours,
    });

    const late = company.book(TODAY, "22:00", "02:00");
    const early = company.book(TODAY, "09:00", "09:20");
    company.act("finish", early);
    const cancelled = company.book(TODAY, "13:00", "14:00");
    company.act("cancel", cancelled, { reason: "x" });
    company.book("2026-10-31", "22:00", "06:00");
    company.book(TODAY, "09:00", "10:00", { personId: gwen });

    const mine = [visit(TODAY, "09:00", "09:20", 33), visit(TODAY, "22:00", "02:00", 400)];
    assert.deepEqual(ask(finn, TODAY), mine);
    assert.deepEqual(ask(finn, TODAY, "field"), mine);
    assert.deepEqual(ask(finn, TOMORROW), []);
    assert.deepEqual(ask(finn, "2026-10-31"), [visit("2026-10-31", "22:00", "06:00", 900)]);
    assert.deepEqual(ask(gwen, TODAY), [visit(TODAY, "09:00", "10:00", 100)]);
    assert.deepEqual(ask(gwen, TODAY, "field"), []);

    company.as("owner", "base.setModule", { id: "scheduling", on: false });
    assert.equal(ask(finn, TODAY), "off");
    assert.equal(onJob(company, jobId), undefined);
    assert.deepEqual(today(company), { attention: [], figures: [] });
    assert.throws(() => company.read(late), /Scheduling is turned off\./);

    company.as("owner", "base.setModule", { id: "scheduling", on: true });
    assert.deepEqual(ask(finn, TODAY), mine);
    assert.equal(company.read(late).state, "booked");
  });

  test("everything works with every other module off", () => {
    const company = setUp({ on: ["scheduling"] });
    const id = company.book(TODAY, "09:00", "12:00");
    company.act("finish", id, {}, "field");
    assert.equal(onJob(company, company.jobId)?.records[0]?.state, "Finished");
  });
});

describe("the sample company", () => {
  /** Tuesday 29 December 2026, 10:00 in New York. */
  const NOW = new Date("2026-12-29T15:00:00Z");
  const DAY = "2026-12-29";
  const open = (now = NOW) => {
    const { engine, storage } = sampleAt(now);
    const run = (personId: string, operation: string, input: object = {}) => {
      const [moduleId = "", name = ""] = operation.split(".");
      return engine.run({ companyId: "sample", personId }, moduleId, name, input) as never;
    };
    const visits = () => storage.list("sample", "scheduling_visits") as unknown as Visit[];
    return { run, visits };
  };

  test("has twelve visits, and two jobs that wait for a date", () => {
    const { run, visits } = open();
    const count = (state: string) => visits().filter((visit) => visit.state === state).length;
    assert.deepEqual([count("finished"), count("booked"), count("cancelled")], [7, 4, 1]);
    const waiting: { id: string }[] = run("dana", "scheduling.waiting");
    assert.deepEqual(
      new Set(waiting.map(({ id }) => id)),
      new Set(["cafe-panel", "garcia-heatpump"]),
    );
  });

  test("never has a person in two places, on any day of the week", () => {
    for (let offset = 0; offset < 7; offset += 1) {
      const all = open(new Date(NOW.getTime() + offset * 86_400_000)).visits();
      const taken = all.filter(({ state }) => state !== "cancelled");
      for (const one of taken) {
        for (const two of taken) {
          if (one.id === two.id || one.personId !== two.personId) continue;
          assert.equal(overlaps(spanOf(one, NEW_YORK), spanOf(two, NEW_YORK)), false);
        }
      }
    }
  });

  test("lets a visitor do the steps in docs/try", () => {
    const { run } = open();
    const plan = { personId: "theo", day: DAY, note: "" };
    const book = (start: string, end: string): { id: string } =>
      run("dana", "scheduling.book", { ...plan, jobId: "garcia-heatpump", start, end });
    assert.throws(() => book("10:00", "12:00"), {
      message:
        "Theo Banner is already booked from 8:00 AM to 11:00 AM on Tue, Dec 29 " +
        "(J-103 Find and fix tripping breaker). Pick another time or person.",
    });
    const { id } = book("15:00", "17:00");
    const move = (start: string, end: string) =>
      run("dana", "scheduling.move", { ...plan, id, version: 1, personId: "priya", start, end });
    assert.throws(() => move("15:00", "17:00"), /Cedar|from 3:00 PM to 7:00 PM/);
    move("13:00", "15:00");
    assert.throws(() => run("dana", "scheduling.cancel", { id, version: 2, reason: "" }));
    run("dana", "scheduling.cancel", { id, version: 2, reason: "They are away" });
    const waiting: { id: string }[] = run("dana", "scheduling.waiting");
    assert.ok(waiting.some((job) => job.id === "garcia-heatpump"));

    const mine: { visits: Visit[] } = run("theo", "scheduling.myDay", { day: DAY });
    assert.deepEqual(
      mine.visits.map((visit) => visit.id),
      ["visit-novak-3", "visit-mill-3"],
    );
    run("theo", "scheduling.finish", { id: "visit-novak-3", version: 1 });
  });

  test("has the step to plan the job that was won, once there is one", () => {
    const { run } = open();
    interface Step {
      order: number;
      path: string;
      done: boolean;
    }
    const step = (personId = "dana") => {
      const steps: Step[] = run(personId, "base.guide");
      return steps.find(({ order }) => order === 40);
    };
    assert.equal(step(), undefined);
    const { review }: { review: string } = run("rosa", "pipeline.deal", { id: "willow-lighting" });
    run("rosa", "pipeline.sendQuote", { id: "willow-lighting", version: 2, review });
    const won: { jobId: string } = run("rosa", "pipeline.winDeal", {
      id: "willow-lighting",
      version: 3,
    });
    const jobs: { id: string; sourceRef: string }[] = run("dana", "base.jobs");
    const jobId = jobs.find(({ sourceRef }) => sourceRef === "pipeline/willow-lighting")?.id;
    assert.ok(jobId, JSON.stringify(won));
    const path = `scheduling/new?job=${jobId}`;
    const waiting = { order: 40, text: "Book a visit for the job you won", path, done: false };
    assert.deepEqual(step(), waiting);
    assert.equal(step("theo"), undefined);

    const plan = { jobId, personId: "wes", day: DAY, start: "13:00", end: "15:00" };
    const visit: { id: string } = run("dana", "scheduling.book", plan);
    assert.equal(step()?.done, true);
    run("dana", "scheduling.cancel", { id: visit.id, version: 1, reason: "x" });
    assert.equal(step()?.done, false);
  });
});
