/* Draws the form of an action from the fields of its input. */
import { type FormEvent, Fragment, type ReactNode, useRef, useState } from "react";
import { type Field, farDays, findProblems, type Shape } from "../../core/fields.ts";
import { useToday } from "../app-context.ts";
import type { Acting } from "../data.tsx";
import { CancelContext } from "../kept.ts";
import { Button, SaveButton } from "./button.tsx";
import { FieldControl } from "./control.tsx";
import { type Draft, toInput } from "./draft.ts";
import { BackAgain, Notice, ProblemNotice } from "./feedback.tsx";
import { LineEditor } from "./line-editor.tsx";
import { SavedNow } from "./saved-now.tsx";
import { SavingFields } from "./saving-fields.tsx";
import { useDraft } from "./use-draft.ts";

interface FormProps<O> {
  /** The fields to show. */
  shape: Shape;
  /** Headings between the fields of a long form. Every field of the shape has to be in one of them. */
  groups?: readonly { title: string; fields: readonly string[] }[];
  /** Values to start from. Anything left out starts as the field says. */
  start?: object;
  /** The start values are only a suggestion, not what is saved in the record. */
  suggests?: boolean;
  // The shape is only known where the form is used, and the engine checks every field anyway.
  action: Acting<never, O>;
  /**
   * Sent along but not shown, such as the id and version of what is being edited. Give the version
   * the page shows now. The form keeps the one that what is typed is based on.
   */
  also?: Readonly<Record<string, unknown>>;
  submit: string;
  look?: "main" | "danger";
  cancel?: ReactNode;
  onDone(result: O): void;
  /** Shown above the buttons, kept up to date while typing. Gets the values as they would be sent. */
  summary?: (input: Record<string, unknown>) => ReactNode;
  /** Only the explicit yes button sends the extra values. Enter and Save just ask. */
  confirm?: (input: Record<string, unknown>) => {
    question: ReactNode;
    keep: string;
    reset: [string, unknown];
    accept: string;
    extra: object;
  } | null;
}

/** The first and usually most important text gets the full width. */
const isWide = (field: Field, index: number) =>
  field.kind === "longText" || field.kind === "picture" || (field.kind === "text" && index === 0);

export function Form<O>(props: FormProps<O>) {
  const { shape, groups, start = {}, suggests, action, also, submit, look = "main" } = props;
  const { cancel, onDone, summary } = props;
  const { problem } = action;
  const name = [submit, also];
  const typing = useDraft({ shape, start, version: also?.version, problem, suggests, name });
  const { draft, savedNow, replaces } = typing;
  const [checked, setChecked] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState(false);
  const confirmation = props.confirm?.(toInput(shape, draft));
  const [wasEarly, setWasEarly] = useState(false);
  /** About a date far from today. Asked once, and the answer counts for that date only. */
  const [question, setQuestion] = useState("");
  const answered = useRef("");
  const today = useToday();
  const form = useRef<HTMLFormElement>(null);
  const problems = { ...problem?.fields, ...checked };

  function change(name: string, value: unknown) {
    typing.change(name, value);
    setWasEarly(false);
    setQuestion("");
    setAsking(false);
    const others = Object.entries(checked).filter(([path]) => path.split(".")[0] !== name);
    setChecked(Object.fromEntries(others));
  }

  function clear() {
    typing.clear();
    setChecked({});
    setQuestion("");
    setAsking(false);
    // The button that was pressed goes away with it.
    form.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }

  function showProblems(found: Record<string, string>) {
    setChecked(found);
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
    );
  }

  /** Dates that were there before, such as the one of hours that are being edited, are not news. */
  function askAbout(input: Record<string, unknown>): string {
    if (!today) return "";
    const saved = start as Record<string, unknown>;
    return Object.entries(farDays(shape, input, today))
      .filter(([name]) => input[name] !== saved[name])
      .map(([, words]) => words)
      .join(" ");
  }

  function sayYes() {
    answered.current = question;
    setQuestion("");
    setAsking(false);
    // This button goes away, so the keyboard goes back to the one it was asked for.
    form.current?.querySelector<HTMLElement>("[type=submit]")?.focus();
    form.current?.requestSubmit();
  }

  async function send(event: FormEvent, confirmed = false) {
    event.preventDefault();
    // A form in a dialog is inside the other form for React, though not on the page.
    event.stopPropagation();
    const isEarly = Boolean(form.current?.querySelector("[aria-busy=true]"));
    setWasEarly(isEarly);
    if (isEarly) return;
    const input = toInput(shape, draft);
    const found = findProblems(shape, input, today);
    if (Object.keys(found).length > 0) return showProblems(found);
    const unsure = askAbout(input);
    if (unsure && unsure !== answered.current) return setQuestion(unsure);
    if (confirmation && !confirmed) {
      setAsking(true);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[data-keep]")?.focus());
      return;
    }
    const seen = typing.version === undefined ? {} : { version: typing.version };
    const saved = typing.sending();
    const answer = await action.run(
      {
        ...input,
        ...also,
        ...seen,
        ...confirmation?.extra,
      } as never,
      typing.currency,
      typing.form,
    );
    // The refreshed page may have a question that did not exist on the first read.
    if (props.confirm) setAsking(!answer);
    if (!answer) return;
    saved();
    onDone(answer.result);
  }

  const names = Object.keys(shape);
  function draw(name: string) {
    const field = shape[name];
    if (!field) return null;
    if (field.kind === "list") {
      return (
        <Fragment key={name}>
          <LineEditor
            field={field}
            lines={draft[name] as Draft[]}
            onChange={(lines) => change(name, lines)}
            problems={problems}
            name={name}
          />
          {name in savedNow && (
            <div className="field wide">
              <SavedNow field={field} value={savedNow[name]} replaced={replaces.includes(name)} />
            </div>
          )}
        </Fragment>
      );
    }
    return (
      <FieldControl
        key={name}
        field={field}
        value={draft[name]}
        onChange={(value) => change(name, value)}
        problem={problems[name]}
        savedNow={name in savedNow ? { value: savedNow[name] } : undefined}
        wide={isWide(field, names.indexOf(name)) || undefined}
      />
    );
  }

  return (
    <form className="form" ref={form} onSubmit={send} noValidate>
      <SavingFields busy={action.busy}>
        {typing.isBack && (
          <BackAgain
            onClear={clear}
            save={typing.save}
            settings={also?.version !== undefined && !suggests}
          />
        )}
        <ProblemNotice of={[action]} back={typing.isBack} />
        {groups
          ? groups.map(({ title, fields }) => (
              <section key={title} className="form-group">
                <h2>{title}</h2>
                <div className="fields">{fields.map(draw)}</div>
              </section>
            ))
          : names.length > 0 && <div className="fields">{names.map(draw)}</div>}
        {summary?.(toInput(shape, draft))}
        <div role="alert" hidden={!wasEarly}>
          {wasEarly && (
            <Notice tone="warn">
              The picture was still loading, so nothing was saved. Press the button again.
            </Notice>
          )}
        </div>
        <div role="alert" hidden={!question}>
          {question && (
            <Notice tone="warn" action={<Button onClick={sayYes}>Yes, save it</Button>}>
              {question} Is that right?
            </Notice>
          )}
        </div>
        {asking && confirmation && (
          <div role="alert">
            <Notice
              tone="warn"
              action={
                <>
                  <Button
                    data-keep
                    onClick={() => {
                      change(...confirmation.reset);
                      form.current?.querySelector<HTMLElement>("[type=submit]")?.focus();
                    }}
                  >
                    {confirmation.keep}
                  </Button>
                  <SaveButton busy={action.busy} onClick={(event) => send(event, true)}>
                    {confirmation.accept}
                  </SaveButton>
                </>
              }
            >
              {confirmation.question}
            </Notice>
          </div>
        )}
      </SavingFields>
      <div className="actions">
        <SaveButton type="submit" look={look} busy={action.busy}>
          {submit}
        </SaveButton>
        <CancelContext value={{ forget: typing.forget, busy: action.busy }}>{cancel}</CancelContext>
      </div>
    </form>
  );
}
