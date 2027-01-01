import { type ReactNode, useEffect, useRef } from "react";
import { formatMoment } from "../../core/days.ts";
import type { Tone } from "../../core/links.ts";
import { Refusal } from "../../core/refusal.ts";
import { useApp } from "../app-context.ts";
import { Unreachable } from "../client.ts";
import { type Problem, type Reading, useCheckSave, useData } from "../data.tsx";
import { restore } from "../kept.ts";
import { useRoute } from "../router.ts";
import { dismiss, type Save, useSaves } from "../saves.ts";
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

/** On a form that shows again what someone typed earlier. */
export function BackAgain({
  onClear,
  save,
  settings,
}: {
  onClear(): void;
  save?: Save;
  settings?: boolean;
}) {
  const clear = <Button onClick={onClear}>Clear what I typed</Button>;
  const news = useRef<HTMLDivElement>(null);
  const answer = save?.answer || save?.reason;
  // An unchanged answer must come back into view on another press, too.
  const attempt = save?.reader;
  useEffect(() => {
    if (answer && attempt) showNotice(news.current);
  }, [answer, attempt]);
  if (save?.answer?.saved)
    return (
      <div className="refusal" role="alert" ref={news}>
        <Notice
          tone="warn"
          action={
            <>
              {save.answer.ref && save.answer.ref !== window.location.hash.slice(2) && (
                <LinkButton to={save.answer.ref}>Open the saved one</LinkButton>
              )}
              {clear}
            </>
          }
        >
          Your first try was saved: {save.label}.{" "}
          {save.answer.changed && "This changed again. Check the current record. "}
          {settings
            ? "Review your changes before saving."
            : "Is this a separate entry? Clear the form first. Otherwise, edit the saved one."}
        </Notice>
      </div>
    );
  if (!save)
    return (
      <Notice tone="warn" action={clear}>
        You typed this earlier. This is not saved yet.
      </Notice>
    );
  return (
    <div className="refusal" role="alert" ref={news}>
      <Notice tone="warn" action={clear}>
        {save.reason && `${save.reason} `}You sent this earlier, but no answer came, so it may be
        saved already. Press the save button again to check.{" "}
        {settings
          ? "Clearing the form does not undo a save."
          : "If you clear it, what you type next is saved as another one. This does not cancel the first save."}
      </Notice>
    </div>
  );
}

/** Left behind, or no button left to ask again. These stay until the person reads them. */
export function SaveNews({ reopen }: { reopen(): void }) {
  const { person } = useApp();
  const saves = useSaves(person.id);
  const check = useCheckSave();
  const { path } = useRoute();
  const news = saves.filter((s) => s.separate || (!s.shown && (s.answer || s.reason)));
  const box = useRef<HTMLDivElement>(null);
  const index = news.findLastIndex((item) => item.answer || item.reason);
  const latest = news[index]?.answer ?? news[index]?.reason;
  useEffect(() => {
    if (latest && !document.querySelector("dialog[open]"))
      box.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [latest, index]);

  useEffect(() => {
    if (!saves.some((s) => !s.answer)) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saves]);
  if (!news.length) return null;
  return (
    <div className="save-news" role="alert" ref={box}>
      {news.map((s) => {
        const { answer, form, page, reason, label } = s;
        const target = answer?.ref ?? page.slice(2);
        const back = () => {
          if (form && !answer?.saved) {
            if (!restore(s)) {
              window.alert("There is already text in that form. Save it or clear it first.");
              return;
            }
            reopen();
          }
          window.location.hash = page;
          if (!form) dismiss(s);
        };
        return (
          <Notice
            key={s.key}
            tone={!answer || answer.changed ? "warn" : answer.saved ? "good" : "bad"}
            action={
              !answer ? (
                !s.waiting && <Button onClick={() => check(s)}>Check save</Button>
              ) : (
                <>
                  {answer.saved ? (
                    target !== path && <LinkButton to={target}>Open the saved one</LinkButton>
                  ) : (
                    <Button onClick={back}>
                      {form ? "Get my entry back" : "Return to the page"}
                    </Button>
                  )}
                  {s.separate && (
                    <Button look="quiet" onClick={() => dismiss(s)}>
                      Dismiss
                    </Button>
                  )}
                </>
              )
            }
          >
            {!answer
              ? `${label}. ${reason ?? "Waiting for an answer."} This may already be saved.`
              : answer.saved
                ? `Saved: ${label}.${answer.changed ? " This changed again. Check the current record." : ""}`
                : `Not saved: ${label}. ${reason ?? ""}`}
          </Notice>
        );
      })}
    </div>
  );
}

/** A phone or zoomed page may have a whole screen between a button and its answer. */
function showNotice(box: HTMLDivElement | null) {
  if (!box) return;
  box.scrollIntoView({ block: "nearest" });
  const focus = document.activeElement?.getBoundingClientRect();
  if (focus && (focus.bottom < 0 || focus.top > window.innerHeight)) {
    box.tabIndex = -1;
    box.focus({ preventScroll: true });
  }
}

/** Why the last try did not work, read aloud at once. Give it every action of the screen. */
export function ProblemNotice({
  of,
  back,
}: {
  back?: boolean;
  of: readonly { problem: Problem | null }[];
}) {
  const { path } = useRoute();
  const { wasPressed } = useData().pause;
  const found = of.find((action) => action.problem)?.problem;
  const problem =
    found?.pending &&
    (back || !found.pending.form || found.pending.separate || found.pending.answer)
      ? null
      : found;
  const saved = problem?.savedRef;
  // On the page of the record itself, it is already there to see.
  const open = saved && path !== saved && <LinkButton to={saved}>Open the saved one</LinkButton>;
  const notice = useRef<HTMLDivElement>(null);
  // On a phone the button is often a screen below this, and a press would seem to do nothing.
  useEffect(() => {
    if (problem) showNotice(notice.current);
  }, [problem]);
  return (
    <div role="alert" className="refusal" tabIndex={-1} hidden={!problem} ref={notice}>
      {problem && (
        <Notice tone="bad" action={open}>
          {problem.message}
          {wasPressed && " That second press did not count. Read this first, then press again."}
        </Notice>
      )}
    </div>
  );
}

/** Under the page while it cannot be read again, so nobody takes old facts for new ones. */
export function Behind() {
  const { behindSince, refresh } = useData();
  const { company } = useApp();
  return (
    <div className="behind" role="status">
      {behindSince !== null && (
        <Notice tone="warn" action={<Button onClick={refresh}>Try again</Button>}>
          Cannot reach the server. What you see is from{" "}
          {formatMoment(new Date(behindSince).toISOString(), company.timeZone)}.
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
