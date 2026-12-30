/* A quote or invoice, looking on screen as it does printed. */
import { Fragment, type ReactNode, useEffect } from "react";
import type { Line } from "../../core/lines.ts";
import { type Totals, taxedCents } from "../../core/money.ts";
import { useApp } from "../app-context.ts";
import { Button } from "./button.tsx";
import { LinesTable, type Tax, TotalsList } from "./lines.tsx";
import { whole } from "./whole.tsx";

/** The browser's own print window, which can also save a PDF. */
export function PrintButton() {
  return <Button onClick={() => window.print()}>Print or save as PDF</Button>;
}

interface PaperProps {
  /** "Quote" or "Draft invoice" */
  kind: string;
  /** Empty until it was sent. */
  number: string;
  /** Dates and references, top right. */
  facts: Readonly<Record<string, ReactNode>>;
  to: { name: string; contact: string; address: string };
  about?: string;
  lines: readonly Line[];
  totals: Totals;
  tax: Tax;
  /** Lines under the total, such as what was paid. */
  after?: Readonly<Record<string, number>>;
  foot?: string;
}

export function Paper(props: PaperProps) {
  const { kind, number, facts, to, about, lines, totals, tax, after, foot } = props;
  const { company } = useApp();
  const name = [kind, number].filter(Boolean).join(" ");
  // For the foot of every printed page, which only takes its words from the root of the page.
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--paper-name", JSON.stringify(name));
    return () => {
      style.removeProperty("--paper-name");
    };
  }, [name]);
  return (
    <article className="paper" aria-label={name}>
      <header className="paper-head">
        <div>
          {company.logo && <img src={company.logo} alt={company.name} />}
          <p className="paper-company">{company.name}</p>
          <p className="lines soft">
            {[company.address, company.phone, company.email].filter(Boolean).join("\n")}
          </p>
        </div>
        <div>
          <p className="paper-kind">{kind}</p>
          <dl className="paper-meta">
            {number && (
              <>
                <dt>Number</dt>
                <dd>{number}</dd>
              </>
            )}
            {Object.entries(facts).map(([label, value]) => (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
      </header>
      <div>
        <p className="small soft">For</p>
        <p className="lines">
          <strong>{to.name}</strong>
          {`\n${[to.contact, to.address].filter(Boolean).join("\n")}`}
        </p>
      </div>
      {about && <p>{whole(about)}</p>}
      <LinesTable lines={lines} />
      <TotalsList totals={totals} tax={tax} taxed={taxedCents(lines)} after={after} />
      {foot && <p className="paper-foot lines">{foot}</p>}
    </article>
  );
}
