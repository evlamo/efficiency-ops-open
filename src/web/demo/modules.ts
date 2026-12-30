/* Finds the modules at build time. src/server/modules.ts does the same on the server. */
import baseModule from "../../core/base/module.ts";
import type { AnyModule } from "../../core/contract.ts";
import { checkModules } from "../../core/registry.ts";

const found = import.meta.glob<AnyModule>("../../modules/*/module.ts", {
  eager: true,
  import: "default",
});

const byFolder = Object.entries(found).map(([path, module]) => [path.split("/").at(-2), module]);

/** The base module first, then every module in menu order. */
export const demoModules: readonly AnyModule[] = [
  baseModule,
  ...checkModules(Object.fromEntries(byFolder)),
];
