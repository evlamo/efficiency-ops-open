import { type ButtonHTMLAttributes, type ReactNode, useContext } from "react";
import { type Acting, useData } from "../data.tsx";
import { CancelContext } from "../kept.ts";
import { hrefTo } from "../router.ts";

/** "main" is for the one thing people come to a screen to do. */
type Look = "main" | "quiet" | "danger" | "plain";

const classFor = (look: Look) => (look === "plain" ? "button" : `button ${look}`);

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: Look;
}

export function Button({ look = "plain", onClick, ...rest }: ButtonProps) {
  const cancel = useContext(CancelContext);
  return (
    <button
      type="button"
      className={classFor(look)}
      disabled={cancel?.busy}
      onClick={(event) => {
        cancel?.forget();
        onClick?.(event);
      }}
      {...rest}
    />
  );
}

/**
 * For what saves or decides something. While it is busy, and during the pause after a refusal, it
 * says that it is not ready. The keyboard stays on it, which "disabled" would not allow. The action
 * itself does not count presses in that time.
 */
export function SaveButton({ busy, ...rest }: ButtonProps & { busy: boolean }) {
  const { isOn } = useData().pause;
  return (
    <>
      <Button aria-disabled={busy || isOn || undefined} {...rest} />
      {busy && rest.type === "submit" && <span role="status">Saving...</span>}
    </>
  );
}

export function IconButton({ label, children, ...rest }: ButtonProps & { label: string }) {
  return (
    <button type="button" className="button quiet icon" aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function LinkButton(props: { to: string; look?: Look; children: ReactNode }) {
  const cancel = useContext(CancelContext);
  return (
    <a className={classFor(props.look ?? "plain")} href={hrefTo(props.to)} onClick={cancel?.forget}>
      {props.children}
    </a>
  );
}

interface ActionButtonProps<I, O> {
  action: Acting<I, O>;
  input: I;
  onDone?: (result: O) => void;
  look?: Look;
  children: ReactNode;
}

/** Does one thing at once, without asking for more. Show its problem with <ProblemNotice>. */
export function ActionButton<I, O>(props: ActionButtonProps<I, O>) {
  const { action, input, onDone, look, children } = props;
  async function act() {
    const answer = await action.run(input);
    if (answer) onDone?.(answer.result);
  }
  return (
    <SaveButton look={look} busy={action.busy} onClick={act}>
      {children}
    </SaveButton>
  );
}
