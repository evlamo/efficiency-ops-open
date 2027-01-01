import { expect, test } from "@playwright/test";
import { build } from "vite";
import { operations } from "../operations.ts";
import { example } from "../save-examples.ts";
import { SERVER } from "./running.ts";
import type { walk } from "./save-forms.tsx";

declare global {
  interface Window {
    walk: typeof walk;
  }
}

// Render the same form and notices for every action shape, including ones normally
// submitted with a single button. Keep this page out of both shipping builds.
test("every form tells how a save ended, even when its first screen is gone", async ({ page }) => {
  const bundle = await build({
    configFile: false,
    define: { "process.env.NODE_ENV": '"production"' },
    envDir: false,
    logLevel: "error",
    build: {
      write: false,
      lib: { entry: "tests/browser/save-forms.tsx", formats: ["es"] },
    },
  });
  if (!Array.isArray(bundle)) throw new Error("Expected one test page");
  await page.route(`${SERVER}/`, (route) =>
    route.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await page.goto(SERVER);
  await page.addScriptTag({ type: "module", content: bundle[0]?.output[0].code });
  await page.waitForFunction(() => typeof window.walk === "function");
  for (const { moduleId, name, isAction } of operations) {
    if (!isAction) continue;
    const action = `${moduleId}.${name}`;
    const { who, input, storage, engine } = example(action);
    const data = structuredClone(storage.dump());
    const history = () => storage.list(who.companyId, "base_history").length;
    const before = history();
    engine.run(who, moduleId, name, input, "comparison", who.personId, "USD");
    const count = history() - before;
    const result = await page.evaluate((args) => window.walk(args), {
      moduleId,
      name,
      who,
      input,
      data,
    });
    expect(result, action).toEqual({
      retry: count,
      correct: count,
      clear: count,
      wait: count,
      revise: count,
      missing: 0,
      late: count,
      refused: 0,
      dropped: 0,
    });
  }
});
