import { companyInput } from "../../core/base/tables.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { Card, Form } from "../kit/index.ts";
import { SettingsPage } from "./settings-page.tsx";

const { name, logo, logoDark, color, tabTitle, icon, ...details } = companyInput;
const brand = { name, logo, logoDark, color, tabTitle, icon };
const GROUPS = [
  { title: "Brand", fields: Object.keys(brand) },
  { title: "Address, money and time", fields: Object.keys(details) },
];

export function CompanyPage() {
  const { company } = useApp();
  const save = baseApi.useAction("saveCompany", "Saved");
  return (
    <SettingsPage tab="company">
      <Card>
        <Form
          shape={{ ...brand, ...details }}
          groups={GROUPS}
          start={company}
          also={{ version: company.version }}
          action={save}
          submit="Save"
          onDone={() => undefined}
        />
      </Card>
    </SettingsPage>
  );
}
