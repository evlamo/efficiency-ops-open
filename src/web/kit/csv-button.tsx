import { type Cell, toCsv } from "../../core/csv.ts";
import { useApp } from "../app-context.ts";
import { Button } from "./button.tsx";

interface CsvButtonProps {
  /** What the file holds, such as "deals". */
  name: string;
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  /** Words on the button, for a page with more than one. */
  children?: string;
}

/** The mark that tells spreadsheets the file is UTF-8. */
const UTF8_MARK = "\ufeff";

/** Saves a list as a file that opens in any spreadsheet. Goes under the list, and not on an empty one. */
export function CsvButton({ name, columns, rows, children = "Save as CSV" }: CsvButtonProps) {
  const { company, today } = useApp();
  function save() {
    const content = UTF8_MARK + toCsv([columns, ...rows]);
    const address = URL.createObjectURL(new Blob([content], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = address;
    link.download = `${company.name} ${name} ${today}.csv`;
    link.click();
    URL.revokeObjectURL(address);
  }
  if (rows.length === 0) return null;
  return (
    <Button look="quiet" onClick={save}>
      {children}
    </Button>
  );
}
