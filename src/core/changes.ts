/* What an edit changed, in words for the history: Phone was "555 0100", is now "555 0199". */
import type { Field, Infer, Shape } from "./fields.ts";

interface Words {
  /** Where the label in the form is a question. */
  label?: string;
  /** For what is stored as an id or in cents. */
  show?: (value: never) => string;
}

function wordsFor({ options }: Field, value: unknown): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  const words = options?.[String(value)] ?? String(value ?? "");
  if (words === "") return "blank";
  return `"${words}"`;
}

/** One sentence for each field that is different. Empty when nothing is. */
export function changesIn<S extends Shape>(
  shape: S,
  before: Readonly<Infer<S>>,
  after: Readonly<Infer<S>>,
  words: Partial<Record<keyof S, Words>> = {},
): string[] {
  const found: string[] = [];
  for (const [name, field] of Object.entries(shape)) {
    const [from, to] = [before[name as keyof S], after[name as keyof S]];
    if (from === to) continue;
    const { label = field.label, show } = words[name] ?? {};
    const say = (value: unknown) => wordsFor(field, show ? show(value as never) : value);
    found.push(`${label} was ${say(from)}, is now ${say(to)}`);
  }
  return found;
}

/** The line for an edit. Saving without a change is in the history too, but says so. */
export function editLine(name: string, changes: readonly string[]): string {
  if (changes.length === 0) return `Saved ${name} without a change`;
  return `Changed the details of ${name}. ${changes.join(". ")}`;
}
