import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Shape } from "../../core/fields.ts";
import { type Acting, useHold, useKeptReason } from "../data.tsx";
import { Button } from "./button.tsx";
import { Form } from "./form.tsx";

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
}

/**
 * The browser's own dialog: it keeps the keyboard inside, and Escape closes it.
 * It stands outside the page, so it looks the same whatever opened it.
 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialog.current?.showModal(), []);
  // The question is about what stood on the page as it was asked.
  useHold(true);
  return createPortal(
    <dialog className="dialog" ref={dialog} aria-labelledby={titleId} onClose={onClose}>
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
  const [open, setOpen] = useState(false);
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
