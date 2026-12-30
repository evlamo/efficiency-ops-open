import assert from "node:assert/strict";
import { test } from "node:test";
import { companyInput } from "../src/core/base/tables.ts";
import { accentTokens, contrast } from "../src/web/brand.ts";

test("any accent color stays readable, in light and dark", () => {
  const steps = [0, 51, 102, 153, 204, 255];
  const hex = (value: number) => value.toString(16).padStart(2, "0");
  const colors = steps.flatMap((r) =>
    steps.flatMap((g) => steps.map((b) => `#${hex(r)}${hex(g)}${hex(b)}`)),
  );
  for (const color of colors) {
    const { light, dark } = accentTokens(color);
    for (const [theme, page] of [
      [light, "#eceef1"],
      [light, "#ffffff"],
      [dark, "#24282c"],
      [dark, "#111315"],
    ] as const) {
      assert.ok(contrast(theme.accentText, page) >= 4.5, `text ${color} on ${page}`);
      assert.ok(contrast(theme.accentInk, theme.accent) >= 4.5, `button ${color}`);
    }
  }
});

test("a readable accent is left as it is", () => {
  const usual = companyInput.color.initial;
  assert.equal(accentTokens(usual).light.accent, usual);
});
