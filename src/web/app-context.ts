/* What every screen may ask: who is looking, at which company, and what they may do. */
import { createContext, useContext } from "react";
import type { Currency } from "../core/base/tables.ts";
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

/** Set around a record that keeps its own currency, such as a sent invoice. */
const CurrencyContext = createContext<Currency | null>(null);
export const InCurrency = CurrencyContext.Provider;

/** The currency amounts are shown in here: that of the record, or else the company's. */
export function useShownCurrency() {
  const own = useContext(CurrencyContext);
  const app = useContext(AppContext);
  return own ?? app?.company.currency;
}

export function useCurrency(): Currency {
  const currency = useShownCurrency();
  if (!currency) throw new Error("Money needs a currency");
  return currency;
}

/** Undefined on a page nobody is signed in to, such as the sign-in page. */
export const useToday = (): Day | undefined => useContext(AppContext)?.today;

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
