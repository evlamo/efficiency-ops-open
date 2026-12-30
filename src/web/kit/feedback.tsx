import type { ReactNode } from "react";
import type { Tone } from "../../core/links.ts";
import { Refusal } from "../../core/refusal.ts";
import { Unreachable } from "../client.ts";
import { type Problem, type Reading, useData } from "../data.tsx";
import { useRoute } from "../router.ts";
import { Button, LinkButton } from "./button.tsx";
import { Page } from "./page.tsx";

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

interface NoticeProps {
  tone: Tone;
  /** Usually the button that solves it. */
  action?: ReactNode;
  children: ReactNode;
}

export function Notice({ tone, action, children }: NoticeProps) {
  return (
    <div className={`notice ${tone}`}>
      <p>{children}</p>
      {action && <div className="actions">{action}</div>}
    </div>
  );
}

/** Why the last try did not work, read aloud at once. Give it every action of the screen. */
export function ProblemNotice({ of }: { of: readonly { problem: Problem | null }[] }) {
  const { path } = useRoute();
  const { wasPressed } = useData().pause;
  const problem = of.find((action) => action.problem)?.problem;
  const saved = problem?.savedRef;
  // On the page of the record itself, it is already there to see.
  const open = saved && path !== saved && <LinkButton to={saved}>Open the saved one</LinkButton>;
  return (
    <div role="alert" hidden={!problem}>
      {problem && (
        <Notice tone="bad" action={open}>
          {problem.message}
          {wasPressed && " That second press did not count. Read this first, then press again."}
        </Notice>
      )}
    </div>
  );
}

/** An empty list says what belongs here and offers the first step. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <p>{children}</p>
      {action}
    </div>
  );
}

function Waiting() {
  return (
    <div className="waiting-rows" role="status">
      <span className="unseen">Loading</span>
      <span />
      <span />
      <span />
    </div>
  );
}

function messageFor(error: Error): string {
  if (error instanceof Refusal || error instanceof Unreachable) return error.message;
  return "This could not be loaded.";
}

/** Trying again cannot bring a record back, so this offers the list it was in. */
function Gone({ message }: { message: string }) {
  const { path } = useRoute();
  const [list = ""] = path.split("/");
  return (
    <Page title="Not found" narrow>
      <Empty action={<LinkButton to={list}>Go to the list</LinkButton>}>{message}</Empty>
    </Page>
  );
}

/** Shows a query: waiting first, then the answer, or what went wrong and a way to try again. */
export function Loaded<T>(props: { from: Reading<T>; children: (data: T) => ReactNode }) {
  const { data, error, retry } = props.from;
  if (error instanceof Refusal && error.kind === "missing") return <Gone message={error.message} />;
  if (error) {
    // The same question gets the same "no", so only other trouble is worth another try.
    const action = !(error instanceof Refusal) && <Button onClick={retry}>Try again</Button>;
    return (
      <div role="alert">
        <Notice tone="bad" action={action}>
          {messageFor(error)}
        </Notice>
      </div>
    );
  }
  return data === undefined ? <Waiting /> : props.children(data);
}
