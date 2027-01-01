import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Shape } from "../../core/fields.ts";
import { type Acting, useHold, useKeptReason } from "../data.tsx";
import { wantsForm } from "../kept.ts";
import { Button } from "./button.tsx";
import { Form } from "./form.tsx";

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
}

/** SavingFields locks its group while the form waits for an answer. */
const isSaving = (dialog: HTMLDialogElement | null) =>
  Boolean(dialog?.querySelector("fieldset:disabled"));

/**
 * The browser's own dialog: it keeps the keyboard inside, and Escape closes it. Not while it is
 * saving: a save that failed would then have no place to say so.
 * It stands outside the page, so it looks the same whatever opened it.
 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
    // A locked field loses the keyboard to the page, and the browser lets only the first Escape
    // be stopped by "cancel". So the key is stopped here, and the back gesture of a phone there.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isSaving(dialog.current)) event.preventDefault();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  // The question is about what stood on the page as it was asked.
  useHold(true);
  return createPortal(
    <dialog
      className="dialog"
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => isSaving(dialog.current) && event.preventDefault()}
      onClose={onClose}
    >
      <h2 id={titleId}>{title}</h2>
      {children}
    </dialog>,
    document.body,
  );
}

interface AskButtonProps<O> {
  /** On the button that opens the dialog, and its title. */
  label: string;
  /** A longer title, for when many buttons on a page have the same label. */
  title?: string;
  look?: "main" | "quiet" | "danger" | "plain";
  /** What to know before doing it. */
  about?: ReactNode;
  shape: Shape;
  start?: object;
  /** The start values are only a suggestion, not what is saved in the record. */
  suggests?: boolean;
  also?: Readonly<Record<string, unknown>>;
  action: Acting<never, O>;
  submit: string;
  /** Marks something that cannot simply be undone. */
  danger?: boolean;
  /** For closing without doing it. "Go back" is clearer when the action itself cancels something. */
  cancelLabel?: string;
  onDone?: (result: O) => void;
}

/** A button for an action that needs a little more, such as a reason or a date. */
export function AskButton<O>(props: AskButtonProps<O>) {
  const {
    label,
    title = label,
    look,
    about,
    danger,
    cancelLabel = "Cancel",
    onDone,
    ...form
  } = props;
  // Get my entry back opens the matching dialog, not just the page behind it.
  const [open, setOpen] = useState(() =>
    wantsForm(Object.keys(form.shape), [form.submit, form.also]),
  );
  const { problem } = form.action;
  const keepReason = useKeptReason();
  useEffect(() => keepReason(open ? problem : null), [open, problem, keepReason]);
  return (
    <>
      <Button look={look} aria-label={title} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <Dialog title={title} onClose={() => setOpen(false)}>
          <div className="stack">
            {about && <p className="soft">{about}</p>}
            <Form
              {...form}
              look={danger ? "danger" : "main"}
              onDone={(result) => {
                setOpen(false);
                onDone?.(result);
              }}
              cancel={<Button onClick={() => setOpen(false)}>{cancelLabel}</Button>}
            />
          </div>
        </Dialog>
      )}
    </>
  );
}
