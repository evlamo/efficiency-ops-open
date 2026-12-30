import { defineSchema } from "../contract.ts";
import { baseTables } from "./tables.ts";

export const base = defineSchema({
  id: "base",
  name: "Company",
  summary: "Customers, jobs, people, history and settings. Always on.",
  order: 0,
  uses: [],
  permissions: {
    see: { label: "Open the app and see jobs", roles: ["owner", "manager", "field"] },
    customers: { label: "See and edit customers", roles: ["owner", "manager"] },
    jobs: { label: "Add and edit jobs", roles: ["owner", "manager"] },
    settings: { label: "Change settings, modules and people", roles: ["owner"] },
  },
  settings: {},
  tables: baseTables,
});
