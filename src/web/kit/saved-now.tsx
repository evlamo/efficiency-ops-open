/* What someone else saved in a field meanwhile, in words, next to what is being typed. */
import type { Field } from "../../core/fields.ts";
import { formatHundredths, formatMoney } from "../../core/money.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { useDayText } from "./dates.ts";

interface SavedNowProps {
  field: Field;
  /** As it is stored, so an amount is in cents. */
  value: unknown;
  id?: string;
  /** Saving puts what is typed in place of all of it. */
  replaced?: boolean;
}

export function SavedNow({ field, value, id, replaced }: SavedNowProps) {
  return (
    <p id={id} className={field.kind === "list" ? "hint lines" : "hint"}>
      Saved now:{" "}
      {field.kind === "ref" ? <Name {...{ field, value }} /> : <Words {...{ field, value }} />}
      {replaced && "\nSaving replaces all of these lines with yours."}
    </p>
  );
}

/** "taxable" or "not taxable". In a row of values, "no" alone would not say no to what. */
const sayFlag = ({ label }: Field, of: unknown) => `${of ? "" : "not "}${label.toLowerCase()}`;

function Name({ field, value }: SavedNowProps) {
  const keep = value ? String(value) : null;
  const { data = [] } = baseApi.useQuery("choices", { kind: field.to ?? "customers", keep });
  const found = data.find(({ id }) => id === value);
  if (!value) return <>nothing</>;
  return <>{found?.label ?? "someone or something else"}</>;
}

function Words({ field, value }: SavedNowProps) {
  const dayText = useDayText();
  const { currency } = useApp().company;

  function wordsFor({ kind, options, item }: Field, of: unknown): string {
    if (kind === "flag") return of ? "yes" : "no";
    if (of === null || of === undefined || of === "") return "nothing";
    if (kind === "picture") return "another picture";
    if (kind === "choice") return options?.[String(of)] ?? String(of);
    if (kind === "day") return dayText(String(of));
    if (kind === "money") return formatMoney(Number(of), currency);
    if (kind === "quantity") return formatHundredths(Number(of));
    if (kind === "percent") return `${formatHundredths(Number(of))}%`;
    if (kind !== "list") return String(of);
    const rows = (of as Record<string, unknown>[]).map((row) =>
      Object.entries(item ?? {})
        .filter(([name, { kind }]) => kind === "flag" || (kind !== "id" && row[name]))
        .map(([name, column]) =>
          column.kind === "flag" ? sayFlag(column, row[name]) : wordsFor(column, row[name]),
        )
        .join(", "),
    );
    return rows.length > 0 ? `\n${rows.join("\n")}` : "nothing";
  }
  return <>{wordsFor(field, value)}</>;
}
