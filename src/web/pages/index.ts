/* Pages that are always there. Same shape as the pages of a module, by first word of the address. */
import type { ComponentType } from "react";
import type { base } from "../../core/base/schema.ts";
import type { PageProps } from "../screens.ts";
import { AboutPage } from "./about.tsx";
import { CompanyPage } from "./company.tsx";
import { CostsPage } from "./costs.tsx";
import { CustomerPage } from "./customer.tsx";
import { CustomerForm } from "./customer-form.tsx";
import { CustomersPage } from "./customers.tsx";
import { HistoryPage } from "./history.tsx";
import { JobPage } from "./job.tsx";
import { JobForm } from "./job-form.tsx";
import { JobsPage } from "./jobs.tsx";
import { ModulesPage } from "./modules.tsx";
import { PasswordPage } from "./password.tsx";
import { PeoplePage } from "./people.tsx";
import { TodayPage } from "./today.tsx";

interface Part {
  permission: keyof typeof base.permissions;
  pages: Readonly<Record<string, ComponentType<PageProps>>>;
}

export const basePages: Readonly<Record<string, Part>> = {
  "": { permission: "see", pages: { "": TodayPage } },
  about: { permission: "see", pages: { "": AboutPage } },
  password: { permission: "see", pages: { "": PasswordPage } },
  jobs: {
    permission: "see",
    pages: { "": JobsPage, new: JobForm, ":id": JobPage, ":id/edit": JobForm },
  },
  customers: {
    permission: "customers",
    pages: { "": CustomersPage, new: CustomerForm, ":id": CustomerPage, ":id/edit": CustomerForm },
  },
  history: { permission: "settings", pages: { "": HistoryPage } },
  settings: {
    permission: "settings",
    pages: {
      "": CompanyPage,
      company: CompanyPage,
      modules: ModulesPage,
      people: PeoplePage,
      costs: CostsPage,
    },
  },
};
