/* Finds the modules: every folder in src/modules. */
import { readdirSync } from "node:fs";
import baseModule from "../core/base/module.ts";
import type { AnyModule } from "../core/contract.ts";
import { checkModules } from "../core/registry.ts";

const FOLDER = new URL("../modules/", import.meta.url);

/** The base module first, then every module in menu order. */
export async function loadModules(): Promise<AnyModule[]> {
  const folders = readdirSync(FOLDER, { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  );
  const found: Record<string, AnyModule> = {};
  for (const { name } of folders) {
    found[name] = (await import(new URL(`${name}/module.ts`, FOLDER).href)).default;
  }
  return [baseModule, ...checkModules(found)];
}
