/* One form control per kind of field. */
import { Minus, Plus } from "lucide-react";
import { type ReactNode, useId } from "react";
import type { Field, FieldKind } from "../../core/fields.ts";
import { useCurrency } from "../app-context.ts";
import { IconButton } from "./button.tsx";
import { nextStep } from "./draft.ts";
import { PictureControl } from "./picture.tsx";
import { SavedNow } from "./saved-now.tsx";
import { SharedPicker } from "./shared-picker.tsx";
import { replaceInitialZero } from "./zero.ts";

export interface ControlProps {
  field: Field;
  value: unknown;
  onChange(value: unknown): void;
  problem?: string;
  /** For a control whose label is shown somewhere else, such as above a column. */
  label?: string;
}

/** What each control passes to its input so the label, hint and problem are read with it. */
export interface InputProps {
  id: string;
  className: string;
  "aria-label"?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  required: boolean;
}

const INPUT_TYPES: Partial<Record<FieldKind, string>> = {
  email: "email",
  password: "password",
  day: "date",
  time: "time",
  color: "color",
};
const NUMBERS: readonly FieldKind[] = ["money", "quantity", "percent", "whole"];

const replacesZero = { ref: replaceInitialZero };

/** Only the input itself. Most forms want FieldControl. */
export function Input(props: ControlProps & { input: InputProps }) {
  const { field, value, onChange, input } = props;
  const text = String(value ?? "");
  switch (field.kind) {
    case "longText":
      return (
        <textarea
          {...input}
          rows={1}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "choice":
      return (
        <select {...input} value={text} onChange={(event) => onChange(event.target.value)}>
          {Object.entries(field.options ?? {}).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      );
    case "ref":
      return <SharedPicker {...{ field, input }} value={text} onChange={onChange} />;
    case "picture":
      return <PictureControl {...{ field, input }} value={text} onChange={onChange} />;
    default: {
      const isNumber = NUMBERS.includes(field.kind);
      const typed = (
        <input
          {...input}
          {...(isNumber && replacesZero)}
          className={isNumber ? `${input.className} number` : input.className}
          type={INPUT_TYPES[field.kind] ?? "text"}
          inputMode={isNumber ? "decimal" : undefined}
          autoComplete={field.autofill ?? "off"}
          value={text}
          onChange={(event) => onChange(event.target.value)}
        />
      );
      if (field.kind === "money") return <WithCurrency>{typed}</WithCurrency>;
      if (field.kind === "percent") {
        return (
          <span className="with-unit">
            {typed}
            <span aria-hidden>%</span>
          </span>
        );
      }
      if (!field.step) return typed;
      return (
        <div className="stepper">
          {typed}
          <IconButton label="Less" onClick={() => onChange(nextStep(field, value, -1))}>
            <Minus size={16} aria-hidden />
          </IconButton>
          <IconButton label="More" onClick={() => onChange(nextStep(field, value, 1))}>
            <Plus size={16} aria-hidden />
          </IconButton>
        </div>
      );
    }
  }
}

/** The currency sign in front of an amount that is being typed. */
export function WithCurrency({ children }: { children: ReactNode }) {
  const currency = useCurrency();
  const sign = new Intl.NumberFormat("en-US", { style: "currency", currency })
    .formatToParts(0)
    .find(({ type }) => type === "currency");
  return (
    <span className="with-unit">
      <span aria-hidden>{sign?.value}</span>
      {children}
    </span>
  );
}

const WIDE: readonly FieldKind[] = ["longText", "picture", "color", "flag"];

interface FieldControlProps extends ControlProps {
  wide?: boolean;
  /** What someone else saved here while this was being typed. */
  savedNow?: { value: unknown };
}

/** A label, the input, a hint, and what is wrong with it. */
export function FieldControl(props: FieldControlProps) {
  const { field, value, onChange, problem, savedNow, wide = WIDE.includes(field.kind) } = props;
  const id = useId();
  const about = [field.hint && `${id}-hint`, savedNow && `${id}-saved`, problem && `${id}-problem`]
    .filter(Boolean)
    .join(" ");
  const input: InputProps = {
    id,
    className: "input",
    "aria-invalid": problem ? true : undefined,
    "aria-describedby": about || undefined,
    required: !field.optional,
  };
  const hint = field.hint && (
    <p id={`${id}-hint`} className="hint">
      {field.hint}
    </p>
  );
  const saved = savedNow && <SavedNow id={`${id}-saved`} field={field} value={savedNow.value} />;
  const wrong = problem && (
    <p id={`${id}-problem`} className="problem">
      {problem}
    </p>
  );
  const className = wide ? "field wide" : "field";
  if (field.kind === "flag") {
    return (
      <div className={className}>
        <label className="check">
          <input
            id={id}
            type="checkbox"
            aria-describedby={about || undefined}
            checked={value === true}
            onChange={(event) => onChange(event.target.checked)}
          />
          {field.label}
        </label>
        {hint}
        {saved}
        {wrong}
      </div>
    );
  }
  return (
    <div className={className}>
      <div className="field-name">
        <label htmlFor={id}>
          {field.label}
          {field.kind === "percent" && <span className="unseen"> in percent</span>}
          {field.optional && <span className="soft"> (optional)</span>}
        </label>
        {(hint || saved) && (
          <div className="hints">
            {hint}
            {saved}
          </div>
        )}
      </div>
      <div className="field-value">
        <Input {...props} input={input} />
        {wrong}
      </div>
    </div>
  );
}
