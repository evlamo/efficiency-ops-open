/* Rules about the code itself, so that a client brand and a missing module cannot be forgotten. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";
import { companyInput } from "../src/core/base/tables.ts";
import { PRODUCT } from "../src/web/product.ts";

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(css|tsx?)$/.test(path) && !path.endsWith(".test.ts"))
  .map((path) => ({
    path: path.split(sep).join("/"),
    text: readFileSync(join("src", path), "utf8"),
  }));

/** The files in which a pattern is found, apart from those where it belongs. */
function found(pattern: RegExp, allowed: string[] = []): string[] {
  return files
    .filter(({ path, text }) => !allowed.includes(path) && pattern.test(text))
    .map(({ path }) => path);
}

test("colors are only typed in the tokens and where a brand is worked out", () => {
  const color =
    /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|oklch|oklab)\(\s*[\d.]/i;
  const allowed = ["web/styles/tokens.css", "web/brand.ts", "core/default-accent.ts"];
  assert.deepEqual(found(color, allowed), []);
});

test("the default accent is only typed in one file", () => {
  const accent = new RegExp(companyInput.color.initial, "i");
  assert.deepEqual(found(accent), ["core/default-accent.ts"]);
});

test("the plan says what each package is for", () => {
  const { dependencies, devDependencies } = JSON.parse(readFileSync("package.json", "utf8"));
  const plan = readFileSync("docs/plan.md", "utf8");
  for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
    assert.ok(plan.includes(`\`${name}\``), name);
  }
});

test("the product name is only typed in one file", () => {
  assert.deepEqual(found(new RegExp(PRODUCT), ["web/product.ts"]), []);
});

test("modules do not import each other, and nothing in the core or the server uses the screens", () => {
  for (const { path, text } of files) {
    const imports = [...text.matchAll(/from "([^"]+)"/g)].map(([, from]) => String(from));
    const [area, moduleId] = path.split("/");
    for (const from of imports.filter((each) => each.startsWith("."))) {
      const target = join(path, "..", from).split(sep).join("/");
      if (area === "modules" && target.startsWith("modules/")) {
        assert.ok(target.startsWith(`modules/${moduleId}/`), `${path} imports ${from}`);
      }
      const isLogic = area === "core" || (area === "modules" && !/\/ui(\/|\.tsx$)/.test(path));
      // The server puts the product name in the page it sends. That file is one line of text.
      const isName = area === "server" && target === "web/product.ts";
      if (isLogic || (area === "server" && !isName)) assert.doesNotMatch(target, /^web\//, path);
    }
    if (area === "core" || path.endsWith("/rules.ts")) assert.ok(!imports.includes("react"), path);
  }
});
