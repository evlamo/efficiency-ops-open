import { ArrowLeft } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { useApp } from "../app-context.ts";
import { useData } from "../data.tsx";
import { hrefTo } from "../router.ts";
import { ProblemNotice } from "./feedback.tsx";
import { whole } from "./whole.tsx";

interface PageFrame {
  title: string;
  /** The page one step up. */
  back?: { to: string; label: string };
  /** Right after the title, a Badge. */
  state?: ReactNode;
  /** One line under the title. */
  about?: ReactNode;
  /** At most one main button, first. All others plain. */
  actions?: ReactNode;
  /** For forms, which are hard to read when wide. */
  narrow?: boolean;
  children: ReactNode;
}

export function Page({ title, back, state, about, actions, narrow, children }: PageFrame) {
  const { company } = useApp();
  const { leftOver } = useData();
  const tab = company.tabTitle || company.name;
  useEffect(() => {
    document.title = `${title} - ${tab}`;
  }, [title, tab]);
  return (
    <div className={narrow ? "page narrow" : "page"}>
      <div className="page-head">
        {back && (
          <a className="back" href={hrefTo(back.to)}>
            <ArrowLeft size={13} aria-hidden /> {back.label}
          </a>
        )}
        <div className="page-top">
          <div className="page-name">
            <div className="page-title">
              <h1>{whole(title)}</h1>
              {state && <>&nbsp;&nbsp;{state}</>}
            </div>
            {about && <p className="soft">{whole(about)}</p>}
          </div>
          {actions && <div className="actions">{actions}</div>}
        </div>
      </div>
      <ProblemNotice of={[{ problem: leftOver }]} />
      {children}
    </div>
  );
}

/** A wide column for the record itself and a narrow one for what belongs to it. */
export function Columns({ children, side }: { children: ReactNode; side: ReactNode }) {
  return (
    <div className="columns">
      <div className="stack">{children}</div>
      <aside className="stack side">{side}</aside>
    </div>
  );
}

/** Two lists of equal weight, under each other when there is no room. */
export function SideBySide({ children }: { children: ReactNode }) {
  return <div className="side-by-side">{children}</div>;
}

interface SectionFrame {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}

export function Section({ title, action, children }: SectionFrame) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{whole(title)}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <div className="card">{children}</div>;
}

/** Labels and values. Leaves out the ones without a value. */
export function Facts({ of }: { of: Readonly<Record<string, ReactNode>> }) {
  const shown = Object.entries(of).filter(
    ([, value]) => value !== undefined && value !== null && value !== false && value !== "",
  );
  return (
    <dl className="facts">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd className="lines">{whole(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
