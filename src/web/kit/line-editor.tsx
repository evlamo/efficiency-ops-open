/* Edits the priced lines of a quote or invoice: src/core/lines.ts. */
import { Plus, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useRef } from "react";
import type { Field } from "../../core/fields.ts";
import { lineCents } from "../../core/money.ts";
import { Button, IconButton } from "./button.tsx";
import { Input } from "./control.tsx";
import { type Draft, toDraft, toInput } from "./draft.ts";
import { keyOf, withKey } from "./merge-lines.ts";
import { Money } from "./money.tsx";

interface LineEditorProps {
  field: Field;
  name: string;
  lines: readonly Draft[];
  onChange(lines: Draft[]): void;
  /** Problems of the whole form, by path, such as "lines.0.quantity". */
  problems: Readonly<Record<string, string>>;
}

/** The amount of a line, or 0 while its numbers are still being typed. */
export function amountOf(line: Readonly<Record<string, unknown>>): number {
  const { quantity, unitCents } = line;
  if (typeof quantity !== "number" || typeof unitCents !== "number") return 0;
  return lineCents({ quantity, unitCents, taxable: false });
}

export function LineEditor({ field, name, lines, onChange, problems }: LineEditorProps) {
  const id = useId();
  const box = useRef<HTMLFieldSetElement>(null);
  const isAdding = useRef(false);
  const shape = field.item ?? {};
  // Ids travel along with a line but are nothing to type.
  const columns = Object.entries(shape).filter(([, { kind }]) => kind !== "id");

  const changeLine = (index: number, key: string, value: unknown) =>
    onChange(lines.map((line, at) => (at === index ? { ...line, [key]: value } : line)));

  function addLine() {
    isAdding.current = true;
    onChange([...lines, withKey(toDraft(shape, { unitCents: 0 }))]);
  }

  // As the line appears, not a frame later: by then someone may be typing its price.
  useLayoutEffect(() => {
    if (!isAdding.current || lines.length === 0) return;
    isAdding.current = false;
    const inputs = box.current?.querySelectorAll<HTMLElement>("textarea");
    inputs?.[inputs.length - 1]?.focus();
  }, [lines.length]);

  return (
    <fieldset className="field wide line-editor" ref={box}>
      <legend className="unseen">{field.label}</legend>
      {lines.length > 0 && (
        <div className="line heads" aria-hidden>
          {columns.map(([key, column]) => (
            <span key={key} className={key === "description" ? "label" : "label number"}>
              {column.label}
            </span>
          ))}
          <span className="label number">Amount</span>
        </div>
      )}
      {lines.map((line, index) => {
        const found = columns.flatMap(([key, column]) => {
          const problem = problems[`${name}.${index}.${key}`];
          return problem ? [`${column.label}: ${problem}`] : [];
        });
        return (
          <div key={keyOf(line)} className="field">
            <div className="line">
              {columns.map(([key, column]) => (
                <div key={key} className="line-cell">
                  <label className="label" htmlFor={`${id}-${index}-${key}`} aria-hidden>
                    {column.label}
                  </label>
                  <LineInput
                    id={`${id}-${index}-${key}`}
                    label={`${column.label}, line ${index + 1}`}
                    field={column}
                    value={line[key]}
                    onChange={(value) => changeLine(index, key, value)}
                    isWrong={`${name}.${index}.${key}` in problems}
                  />
                </div>
              ))}
              <output className="number line-cell">
                <span className="label">Amount</span>
                <Money cents={amountOf(toInput(shape, line))} />
              </output>
              <IconButton
                label={`Remove line ${index + 1}`}
                onClick={() => onChange(lines.filter((_, at) => at !== index))}
              >
                <Trash2 size={16} aria-hidden />
              </IconButton>
            </div>
            {found.length > 0 && <p className="problem">{found.join(" ")}</p>}
          </div>
        );
      })}
      {problems[name] && <p className="problem">{problems[name]}</p>}
      <div>
        <Button look="quiet" onClick={addLine}>
          <Plus size={16} aria-hidden /> Add a line
        </Button>
      </div>
    </fieldset>
  );
}

interface LineInputProps {
  id: string;
  label: string;
  field: Field;
  value: unknown;
  onChange(value: unknown): void;
  isWrong: boolean;
}

function LineInput({ id, label, field, value, onChange, isWrong }: LineInputProps) {
  if (field.kind === "flag") {
    return (
      <label className="check">
        <input
          id={id}
          type="checkbox"
          aria-label={label}
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
    );
  }
  const input = {
    id,
    className: "input",
    "aria-label": label,
    "aria-invalid": isWrong || undefined,
    required: !field.optional,
  } as const;
  return <Input {...{ field, value, onChange }} input={input} />;
}
