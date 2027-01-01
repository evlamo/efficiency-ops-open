import { companyInput } from "../../core/base/tables.ts";
import { formatMoney } from "../../core/money.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { Card, Form, Loaded } from "../kit/index.ts";
import { SettingsPage } from "./settings-page.tsx";

const { name, logo, logoDark, color, tabTitle, icon, ...details } = companyInput;
const brand = { name, logo, logoDark, color, tabTitle, icon };
const GROUPS = [
  { title: "Brand", fields: Object.keys(brand) },
  { title: "Address, money and time", fields: Object.keys(details) },
];

export function CompanyPage() {
  const { company } = useApp();
  const from = company.currency;
  const save = baseApi.useAction("saveCompany", "Saved");
  const impact = baseApi.useQuery("currencyImpact", {});
  return (
    <SettingsPage tab="company">
      <Card>
        <Loaded from={impact}>
          {({ counts, example, review }) => (
            <Form
              shape={{ ...brand, ...details }}
              groups={GROUPS}
              start={company}
              also={{ version: company.version }}
              action={save}
              submit="Save"
              confirm={({ currency }) => {
                if (!review || currency === from) return null;
                const to = String(currency);
                return {
                  question: (
                    <>
                      <strong>
                        Change the currency from {from} to {to}?
                      </strong>
                      <br />
                      Counts include modules that are off:
                      <br />
                      {Object.entries(counts)
                        .map(([kind, count]) => `${kind}: ${count}`)
                        .join(" · ")}
                      <br />
                      {(counts["Billed hours"] ||
                        counts["Hours on fixed-price jobs"] ||
                        counts["Hours not charged"]) &&
                        `Billing these hours later or again uses ${to}. `}
                      Amounts are not converted. {formatMoney(example, from)} becomes{" "}
                      {formatMoney(example, to)}. Sent quotes and invoices, agreed prices, requests
                      and orders keep their currency.
                    </>
                  ),
                  keep: `Keep ${from}`,
                  reset: ["currency", from],
                  accept: `Change to ${to}`,
                  extra: { currencyReview: `${review}:${to}` },
                };
              }}
              onDone={() => undefined}
            />
          )}
        </Loaded>
      </Card>
    </SettingsPage>
  );
}
