import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  findProblems,
  id,
  list,
  longText,
  money,
  optional,
  percent,
  quantity,
  whole,
} from "../src/core/fields.ts";
import { invoiceLine } from "../src/core/lines.ts";
import { type Draft, mergeDraft, nextStep, toDraft, toInput } from "../src/web/kit/draft.ts";

test("plus and minus go to the next full step and stay within the limits", () => {
  const hours = quantity("Hours", { min: 25, max: 2400, step: 25 });
  assert.equal(nextStep(hours, "1", 1), "1.25");
  assert.equal(nextStep(hours, "1.1", 1), "1.25");
  assert.equal(nextStep(hours, "1.1", -1), "1");
  assert.equal(nextStep(hours, "0.25", -1), "0.25");
  assert.equal(nextStep(hours, "24", 1), "24");
  assert.equal(nextStep(hours, "", 1), "0.25");
  assert.equal(nextStep(hours, "soon", 1), "0.25");
  assert.equal(nextStep(whole("Count", { step: 1 }), "3", 1), "4");
  assert.equal(nextStep(whole("Count", { step: 1 }), "0", -1), "0");
});

test("a comma for cents is refused with what to type instead, in every kind of number", () => {
  const shape = {
    price: money("Price"),
    hours: quantity("Hours"),
    tax: percent("Tax"),
    lines: list("Lines", invoiceLine),
  };
  const typed = (value: string) =>
    toInput(shape, {
      price: value,
      hours: value,
      tax: value,
      lines: [{ ...toDraft(invoiceLine, { description: "Labor" }), unitCents: value }],
    });
  const point = "Use a point, like 12.50.";
  assert.deepEqual(findProblems(shape, typed("12,50")), {
    price: point,
    hours: point,
    tax: point,
    "lines.0.unitCents": point,
  });
  assert.equal(findProblems(shape, typed("soon")).price, "Enter a number.");
  assert.deepEqual(findProblems(shape, typed("12.50")), {});
  assert.equal(findProblems({ days: whole("Days") }, { days: "12,5" }).days, "Enter a number.");
});

describe("lines that two people changed keep what the other did", () => {
  const shape = {
    lines: list("Lines", { ...invoiceLine, workRef: optional(id("Work")) }),
    note: longText("Note"),
  };
  interface Line {
    description: string;
    unitCents: number;
    workRef?: string;
  }
  const line = (description: string, dollars: number, workRef?: string): Line => ({
    description,
    unitCents: dollars * 100,
    workRef,
  });
  const record = (lines: readonly object[]) => ({ lines, note: "" });

  /** The lines after Olive typed and Mona saved, such as "Lights 1000". */
  function merge(
    before: readonly object[],
    typing: (lines: Draft[]) => Draft[],
    saved: readonly object[],
  ) {
    const from = toDraft(shape, record(before));
    const typed = { ...from, lines: typing(from.lines as Draft[]) };
    const { draft, savedNow, replaces } = mergeDraft(shape, from, typed, record(saved));
    const { lines } = toInput(shape, draft) as unknown as { lines: Line[] };
    return {
      replaces: replaces.length > 0,
      lines: lines.map(({ description, unitCents }) => `${description} ${unitCents / 100}`),
      isShown: "lines" in savedNow,
    };
  }
  const change = (at: number, values: object) => (lines: Draft[]) =>
    lines.map((one, index) => (index === at ? { ...one, ...values } : one));
  const without = (at: number) => (lines: Draft[]) => lines.filter((_, index) => index !== at);
  const plus = (description: string, unitCents: string) => (lines: Draft[]) => [
    ...lines,
    { ...toDraft(invoiceLine, { description }), unitCents, workRef: "" },
  ];

  const lights = line("Lights", 1000);
  const trip = line("Trip", 50);
  const fuel = line("Fuel", 20);
  const cases: [string, readonly object[], (lines: Draft[]) => Draft[], object[], string[]][] = [
    [
      "a price stays when only the text was typed",
      [lights],
      change(0, { description: "Lights, warm" }),
      [line("Lights", 1250)],
      ["Lights, warm 1250"],
    ],
    [
      "a line that was added stays",
      [lights],
      change(0, { description: "Lights, warm" }),
      [lights, trip],
      ["Lights, warm 1000", "Trip 50"],
    ],
    [
      "a line that was added above stays above",
      [lights],
      change(0, { unitCents: "900.00" }),
      [trip, lights],
      ["Trip 50", "Lights 900"],
    ],
    [
      "a line that was removed does not come back",
      [lights, trip, fuel],
      change(2, { unitCents: "25.00" }),
      [lights, fuel],
      ["Lights 1000", "Fuel 25"],
    ],
    [
      "what was removed here stays removed, and another price is kept",
      [lights, trip, fuel],
      without(1),
      [line("Lights", 1250), trip, fuel],
      ["Lights 1250", "Fuel 20"],
    ],
    [
      "both added a line",
      [lights],
      plus("Fuel", "20.00"),
      [lights, trip],
      ["Lights 1000", "Trip 50", "Fuel 20"],
    ],
    [
      "both added the same line",
      [lights],
      plus("Trip", "50"),
      [lights, trip],
      ["Lights 1000", "Trip 50"],
    ],
    [
      "both changed the same price, and what was typed stays",
      [lights, trip],
      change(0, { unitCents: "900.00" }),
      [line("Lights", 1250), line("Trip", 60)],
      ["Lights 900", "Trip 60"],
    ],
    [
      "a line that was typed on stays, also when the other person removed it",
      [lights, trip],
      change(1, { unitCents: "60.00" }),
      [lights],
      ["Lights 1000", "Trip 60"],
    ],
    [
      "both wrote the first line, in the empty one the form starts with",
      [{}],
      change(0, { description: "Fuel", unitCents: "20" }),
      [trip],
      ["Trip 50", "Fuel 20"],
    ],
    [
      "work from another part of the app is known by what it is",
      [line("Hours", 100, "time/a"), line("Hours", 100, "time/b")],
      without(0),
      [line("Hours", 100, "time/a"), line("Hours at night", 130, "time/b")],
      ["Hours at night 130"],
    ],
  ];
  for (const [title, before, typing, saved, expected] of cases) {
    test(title, () => {
      const { lines, isShown, replaces } = merge(before, typing, saved);
      assert.equal(replaces, false);
      assert.deepEqual(lines, expected);
      const isSaved =
        JSON.stringify(expected) === JSON.stringify(merge(saved, (all) => all, saved).lines);
      assert.equal(isShown, !isSaved, "what is saved now is shown when it differs");
    });
  }

  // Which saved line is the typed one is a guess here. A wrong one would put the price of one thing
  // on another, so what was typed stays whole and the form says that it replaces the others.
  const unclear: [string, (lines: Draft[]) => Draft[], object[], string[]][] = [
    [
      "a line that was rewritten completely",
      change(0, { description: "Lights, warm" }),
      [line("Crane", 5000)],
      ["Lights, warm 1000"],
    ],
    [
      "a line that was split in two",
      change(0, { description: "Lights, warm" }),
      [line("Lamps", 700), line("Labor", 550)],
      ["Lights, warm 1000"],
    ],
    [
      "a line that was removed here and rewritten there",
      (lines) => plus("Fuel", "20")(without(0)(lines)),
      [line("Crane", 5000)],
      ["Fuel 20"],
    ],
  ];
  for (const [title, typing, saved, expected] of unclear) {
    test(`${title} is not guessed at`, () => {
      const merged = merge([lights], typing, saved);
      assert.deepEqual(merged, { lines: expected, isShown: true, replaces: true });
    });
  }

  test("the same once more, after a second refusal", () => {
    const from = toDraft(shape, record([lights]));
    const typed = { ...from, lines: change(0, { description: "Warm" })(from.lines as Draft[]) };
    const first = mergeDraft(shape, from, typed, record([trip, lights]));
    const again = mergeDraft(shape, first.from, first.draft, record([trip, line("Lights", 1250)]));
    const { lines } = toInput(shape, again.draft) as unknown as { lines: Line[] };
    assert.deepEqual(
      lines.map(({ description, unitCents }) => `${description} ${unitCents / 100}`),
      ["Trip 50", "Warm 1250"],
    );
  });
});
