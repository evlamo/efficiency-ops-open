import type { AnyModule } from "./contract.ts";

/** Checks the modules found in src/modules and puts them in menu order. */
export function checkModules(found: Readonly<Record<string, AnyModule>>): AnyModule[] {
  for (const [folder, module] of Object.entries(found)) {
    const { id } = module.schema;
    if (!/^[a-z]+$/.test(id)) throw new Error(`Module id "${id}" must be lower case letters only`);
    if (id !== folder)
      throw new Error(`Module "${id}" must live in src/modules/${id}, not ${folder}`);
    const shared = Object.keys(module.queries).filter((name) => name in module.actions);
    if (shared.length > 0) throw new Error(`${id}: "${shared[0]}" is both a query and an action`);
    for (const [name, operation] of Object.entries({ ...module.queries, ...module.actions })) {
      if (operation.permission in module.schema.permissions) continue;
      throw new Error(`${id}.${name} needs an unknown permission "${operation.permission}"`);
    }
  }
  return Object.values(found).sort((a, b) => a.schema.order - b.schema.order);
}
