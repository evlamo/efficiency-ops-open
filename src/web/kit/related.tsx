/*
 * What the modules that are on know about a job or customer, each in its own panel.
 * Those with nothing yet share one panel with the buttons that start something.
 */
import type { Collected } from "../../core/contract.ts";
import type { Related } from "../../core/links.ts";
import { LinkButton } from "./button.tsx";
import { Section } from "./page.tsx";
import { RecordRows } from "./rows.tsx";

interface RelatedProps {
  parts: readonly Collected<Related>[];
  /** Module whose page this is, so it does not list itself. */
  except?: string;
}

export function RelatedPanels({ parts, except }: RelatedProps) {
  const others = parts.filter(({ moduleId }) => moduleId !== except);
  const filled = others.filter(({ value }) => value.records.length > 0);
  const starts = others.filter(({ value }) => value.records.length === 0 && value.start);
  return (
    <>
      {filled.map(({ moduleId, moduleName, value }) => (
        <Section key={moduleId} title={moduleName} action={<Start of={value} />}>
          <RecordRows of={value.records} />
        </Section>
      ))}
      {starts.length > 0 && (
        <Section title="Next steps">
          <div className="actions">
            {starts.map(({ moduleId, value }) => (
              <Start key={moduleId} of={value} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

function Start({ of: { start } }: { of: Related }) {
  return (
    start && (
      <LinkButton to={start.path} look="quiet">
        {start.label}
      </LinkButton>
    )
  );
}
