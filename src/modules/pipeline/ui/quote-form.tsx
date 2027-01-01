import { Fragment } from "react";
import { taxedCents } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import {
  Form,
  finishedLines,
  LinkButton,
  Loaded,
  Money,
  Notice,
  Page,
  TotalsList,
} from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { linesOf, sumsOf, totalOf } from "../rules.ts";
import { quoteInput } from "../schema.ts";
import { pipelineApi } from "./api.ts";

export function QuoteForm({ id }: PageProps) {
  const { company } = useApp();
  const save = pipelineApi.useAction("saveQuote", "Quote saved");
  const reading = pipelineApi.useQuery("deal", { id });
  const tax = { name: company.taxName, percent: company.taxPercent };

  function summary({ lines, discountPercent }: Record<string, unknown>) {
    const discount = typeof discountPercent === "number" ? discountPercent : 0;
    const quote = { lines: finishedLines(lines), discountPercent: discount };
    // With a discount the subtotal alone would not match the lines above it.
    if (discount > 0) return <Sums of={sumsOf({ ...quote, taxPercent: tax.percent }, company)} />;
    return (
      <TotalsList
        totals={totalOf({ ...quote, taxPercent: tax.percent })}
        tax={tax}
        taxed={taxedCents(linesOf(quote))}
      />
    );
  }

  return (
    <Loaded from={reading}>
      {({ deal }) => {
        const { billing, ...rest } = quoteInput;
        // A job keeps the way it is billed, so there is nothing to choose once there is one.
        const [shape, also] = deal.jobId
          ? [rest, { billing: deal.billing }]
          : [{ ...rest, billing }, {}];
        return (
          <Page
            title={deal.lines.length > 0 ? "Edit quote" : "Write the quote"}
            back={{ to: `pipeline/${id}`, label: deal.title }}
          >
            {deal.stage === "quoted" && (
              <Notice tone="warn">
                This quote was already sent. If you change it, you will need to send it again.
                {deal.currency !== company.currency &&
                  ` It was sent in ${deal.currency}. This revision uses ${company.currency}. Check the amounts. They are not converted.`}
              </Notice>
            )}
            <Form
              shape={shape}
              start={{ ...deal, lines: deal.lines.length > 0 ? deal.lines : [{}] }}
              also={{ ...also, id, version: deal.version }}
              action={save}
              submit="Save quote"
              cancel={<LinkButton to={`pipeline/${id}`}>Cancel</LinkButton>}
              onDone={() => goInstead(`pipeline/${id}`)}
              summary={summary}
            />
          </Page>
        );
      }}
    </Loaded>
  );
}

function Sums({ of }: { of: ReturnType<typeof sumsOf> }) {
  return (
    <dl className="totals">
      {of.map(({ label, cents }, index) => {
        const look = index === of.length - 1 ? "total" : undefined;
        return (
          <Fragment key={label}>
            <dt className={look}>{label}</dt>
            <dd className={look}>
              <Money cents={cents} />
            </dd>
          </Fragment>
        );
      })}
    </dl>
  );
}
