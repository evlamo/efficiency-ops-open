/* What every screen may ask: who is looking, at which company, and what they may do. */
import { createContext, useContext } from "react";
import type { Company, SchemaFacts } from "../core/contract.ts";
import type { Day } from "../core/days.ts";
import type { Role } from "../core/roles.ts";

export interface App {
  person: { id: string; name: string; role: Role };
  company: Company;
  today: Day;
  modules: readonly { id: string; name: string; on: boolean; waiting: number }[];
}

export const AppContext = createContext<App | null>(null);

export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("This needs an AppContext around it");
  return {
    ...app,
    isOn: (moduleId: string) => app.modules.some(({ id, on }) => id === moduleId && on),
    /** Hides what would be refused anyway. The engine is what enforces it. */
    can: <S extends SchemaFacts>(schema: S, permission: keyof S["permissions"] & string) =>
      schema.permissions[permission]?.roles.includes(app.person.role) ?? false,
  };
}
