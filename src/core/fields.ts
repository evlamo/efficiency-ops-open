/*
 * One description of a value is used three times: to check what people send,
 * to create the database column, and to draw the form.
 */
import { isDay, isTime } from "./days.ts";
import { Refusal } from "./refusal.ts";

export type FieldKind =
  | "id"
  | "text"
  | "longText"
  | "email"
  | "password"
  | "money"
  | "quantity"
  | "percent"
  | "whole"
  | "day"
  | "time"
  | "moment"
  | "choice"
  | "flag"
  | "ref"
  | "color"
  | "picture"
  | "list"
  | "data";

/** The shared records a "ref" field can point at. */
export type SharedKind = "customers" | "jobs" | "people";

export interface Field<T = unknown> {
  readonly kind: FieldKind;
  readonly label: string;
  readonly hint?: string;
  readonly optional: boolean;
  /** Used for empty forms, for settings nobody has saved yet, and for optional values left out. */
  readonly initial: T;
  readonly min?: number;
  readonly max?: number;
  /** Gives a number plus and minus buttons that go this far. Rules are for the action to check. */
  readonly step?: number;
  /** Stored value to shown words, for a "choice". */
  readonly options?: Readonly<Record<string, string>>;
  readonly to?: SharedKind;
  readonly item?: Shape;
  /** What a browser or password manager may fill in, such as "username". */
  readonly autofill?: string;
}

export interface OptionalField<T = unknown> extends Field<T> {
  readonly optional: true;
}

export type Shape = Readonly<Record<string, Field>>;

type ValueOf<F> = F extends Field<infer T> ? T : never;

/** The checked value a shape describes. */
export type Infer<S extends Shape> = { -readonly [K in keyof S]: ValueOf<S[K]> };

type OptionalKeys<S extends Shape> = {
  [K in keyof S]: S[K] extends OptionalField ? K : never;
}[keyof S];

/** What a caller has to send: optional fields may be left out. */
export type Given<S extends Shape> = Omit<Infer<S>, OptionalKeys<S>> &
  Partial<Pick<Infer<S>, OptionalKeys<S>>>;

interface TextOptions {
  hint?: string;
  min?: number;
  max?: number;
  initial?: string;
  autofill?: string;
}

interface NumberOptions {
  hint?: string;
  min?: number;
  max?: number;
  step?: number;
  initial?: number;
}

const MAX_NUMBER = 100_000_000_000;

export function text(label: string, options: TextOptions = {}): Field<string> {
  return { kind: "text", label, optional: false, initial: "", max: 200, ...options };
}

/** Text that may be left empty. Stored as "", never null. */
export function optionalText(label: string, options: TextOptions = {}): OptionalField<string> {
  return { ...text(label, options), optional: true };
}

export function longText(label: string, options: TextOptions = {}): OptionalField<string> {
  return { ...optionalText(label, { max: 4000, ...options }), kind: "longText" };
}

export function email(label: string, options: TextOptions = {}): Field<string> {
  return { ...text(label, options), kind: "email" };
}

/** Never part of a table: src/server/passwords.ts turns it into a hash. */
export function password(label: string, options: TextOptions = {}): Field<string> {
  return { ...text(label, options), kind: "password" };
}

function number(kind: FieldKind, label: string, options: NumberOptions): Field<number> {
  return { kind, label, optional: false, initial: 0, min: 0, max: MAX_NUMBER, ...options };
}

/** Whole cents. Name the field with "Cents" at the end. */
export function money(label: string, options: NumberOptions = {}): Field<number> {
  return number("money", label, options);
}

/** Whole hundredths: 150 is one and a half. */
export function quantity(label: string, options: NumberOptions = {}): Field<number> {
  return number("quantity", label, { min: 1, max: 10_000_000, initial: 100, ...options });
}

/** Whole hundredths of a percent: 825 is 8.25%. */
export function percent(label: string, options: NumberOptions = {}): Field<number> {
  return number("percent", label, { max: 10_000, ...options });
}

export function whole(label: string, options: NumberOptions = {}): Field<number> {
  return number("whole", label, options);
}

export function day(label: string, options: TextOptions = {}): Field<string> {
  return { kind: "day", label, optional: false, initial: "", ...options };
}

export function time(label: string, options: TextOptions = {}): Field<string> {
  return { kind: "time", label, optional: false, initial: "", ...options };
}

export function moment(label: string): Field<string> {
  return { kind: "moment", label, optional: false, initial: "" };
}

export function choice<const O extends Readonly<Record<string, string>>>(
  label: string,
  options: O,
  initial: keyof O & string,
  hint?: string,
): Field<keyof O & string> {
  return { kind: "choice", label, optional: false, initial, options, hint };
}

export function flag(label: string, initial = false, hint?: string): OptionalField<boolean> {
  return { kind: "flag", label, optional: true, initial, hint };
}

export function ref(label: string, to: SharedKind, hint?: string): Field<string> {
  return { kind: "ref", label, optional: false, initial: "", to, hint };
}

/** The id or ref of any other record. Indexed, and not shown as a form control. */
export function id(label: string): Field<string> {
  return { kind: "id", label, optional: false, initial: "", max: 100 };
}

export function color(label: string, initial: string, hint?: string): Field<string> {
  return { kind: "color", label, optional: false, initial, hint };
}

/** A small PNG, JPEG or WebP kept as a data address. Empty when there is none. */
export function picture(label: string, hint?: string): OptionalField<string> {
  return { kind: "picture", label, optional: true, initial: "", hint };
}

export function list<const S extends Shape>(
  label: string,
  item: S,
  options: NumberOptions = {},
): Field<Infer<S>[]> {
  const { hint, min = 0, max = 200 } = options;
  return { kind: "list", label, optional: false, initial: [], item, hint, min, max };
}

/** Anything that survives JSON. As input it is passed on unchecked, so the action must check it. */
export function data<T>(label: string, initial: T): Field<T> {
  return { kind: "data", label, optional: false, initial };
}

/** Allows "no value", stored as null. For text use optionalText instead. */
export function optional<T>(field: Field<T>): OptionalField<T | null> {
  return { ...field, optional: true, initial: null };
}

/** The version of the record the person was looking at. Lets a late edit be refused. */
export function version(): Field<number> {
  return whole("Version", { min: 1 });
}

export function initialValues<S extends Shape>(shape: S): Infer<S> {
  const entries = Object.entries(shape).map(([key, field]) => [
    key,
    structuredClone(field.initial),
  ]);
  return Object.fromEntries(entries);
}

const NUMBER_KINDS: readonly FieldKind[] = ["money", "quantity", "percent", "whole"];
const HUNDREDTHS: readonly FieldKind[] = ["money", "quantity", "percent"];
const MAX_PICTURE_LENGTH = 280_000;
const PICTURE_STARTS: Readonly<Record<string, string>> = {
  "image/png": "iVBORw0KGgo",
  "image/jpeg": "/9j/",
  "image/webp": "UklGR",
};

function problemWithNumber(field: Field, value: unknown): string | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return "Enter a number.";
  const shown = (limit: number) => (HUNDREDTHS.includes(field.kind) ? limit / 100 : limit);
  if (field.min !== undefined && value < field.min) return `Must be at least ${shown(field.min)}.`;
  if (field.max !== undefined && value > field.max) return `Must be at most ${shown(field.max)}.`;
  return null;
}

function problemWithPicture(value: string): string | null {
  const match = /^data:(image\/[a-z]+);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  const start = PICTURE_STARTS[match?.[1] ?? ""];
  if (!match || !start || !match[2]?.startsWith(start)) return "Use a PNG, JPEG or WebP picture.";
  return value.length > MAX_PICTURE_LENGTH
    ? "This picture is too large. Use one under 200 KB."
    : null;
}

function problemWithText(field: Field, value: string): string | null {
  switch (field.kind) {
    case "email":
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : "Enter a full email address.";
    case "day":
      return isDay(value) ? null : "Pick a date.";
    case "time":
      return isTime(value) ? null : "Enter a time.";
    case "color":
      return /^#[0-9a-f]{6}$/i.test(value) ? null : "Pick a color.";
    case "choice":
      return Object.hasOwn(field.options ?? {}, value) ? null : "Pick one from the list.";
    case "picture":
      return problemWithPicture(value);
    case "password":
      if (value.length < (field.min ?? 0)) return `Use at least ${field.min} characters.`;
      return value.length > 200 ? "Use at most 200 characters." : null;
    default:
      return field.max !== undefined && value.length > field.max
        ? `Use at most ${field.max} characters.`
        : null;
  }
}

function isBlank(value: unknown): boolean {
  return (
    value === undefined || value === null || (typeof value === "string" && value.trim() === "")
  );
}

function readValue(
  field: Field,
  value: unknown,
  path: string,
  problems: Record<string, string>,
): unknown {
  if (isBlank(value)) {
    if (!field.optional) problems[path] = field.kind === "ref" ? "Pick one." : "This is required.";
    return field.initial;
  }
  if (field.kind === "data") return value;
  if (field.kind === "list") return readList(field, value, path, problems);
  let problem: string | null;
  let result = value;
  if (field.kind === "flag") {
    problem = typeof value === "boolean" ? null : "Must be yes or no.";
  } else if (NUMBER_KINDS.includes(field.kind)) {
    problem = problemWithNumber(field, value);
  } else if (typeof value === "string") {
    result = value.trim();
    problem = problemWithText(field, value.trim());
  } else {
    problem = "Must be text.";
  }
  if (problem) problems[path] = problem;
  return result;
}

function readList(
  field: Field,
  value: unknown,
  path: string,
  problems: Record<string, string>,
): unknown {
  if (!Array.isArray(value)) {
    problems[path] = "Must be a list.";
    return [];
  }
  if (value.length < (field.min ?? 0)) problems[path] = "Add at least one line.";
  if (value.length > (field.max ?? 200)) problems[path] = `Use at most ${field.max} lines.`;
  return value.map((item, index) =>
    readShape(field.item ?? {}, item, `${path}.${index}.`, problems),
  );
}

function readShape(shape: Shape, input: unknown, prefix: string, problems: Record<string, string>) {
  const given = (typeof input === "object" && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  const result: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(shape)) {
    result[key] = readValue(field, given[key], prefix + key, problems);
  }
  return result;
}

/** Problems by field path. Empty when the input is fine. Used by forms before sending. */
export function findProblems(shape: Shape, input: unknown): Record<string, string> {
  const problems: Record<string, string> = {};
  readShape(shape, input, "", problems);
  return problems;
}

/** Returns the checked values, without anything the shape does not name. Refuses if a field is wrong. */
export function check<S extends Shape>(shape: S, input: unknown): Infer<S> {
  const problems: Record<string, string> = {};
  const result = readShape(shape, input, "", problems);
  if (Object.keys(problems).length > 0) {
    throw new Refusal("invalid", "Some fields need another look.", problems);
  }
  return result as Infer<S>;
}
