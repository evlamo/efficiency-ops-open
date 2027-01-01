import { Briefcase, CircleCheck } from "lucide-react";
import { base } from "../../core/base/schema.ts";
import { formatDay } from "../../core/days.ts";
import type { Figure, GuideStep, Tone } from "../../core/links.ts";
import { formatHundredths, formatMoney } from "../../core/money.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import { useData } from "../data.tsx";
import { Columns, Empty, LinkButton, Loaded, Page, Row, Rows, Section } from "../kit/index.ts";
import { allScreens } from "../screens.ts";

/** What is late or went wrong comes first, whichever module it is from. */
const URGENCY: readonly Tone[] = ["bad", "warn", "good", "info", "neutral"];

export function TodayPage() {
  const { today, modules, can } = useApp();
  const { client } = useData();
  const reading = baseApi.useQuery("today", {});
  if (modules.every(({ on }) => !on) && can(base, "settings")) {
    return (
      <Page title="Today" about={formatDay(today)} narrow>
        <Empty
          action={
            <LinkButton to="settings/modules" look="main">
              Choose modules
            </LinkButton>
          }
        >
          No modules are on yet. Turn on the ones you need, and anything that needs your attention
          shows up here.
        </Empty>
      </Page>
    );
  }
  return (
    <Page title="Today" about={formatDay(today)}>
      <Loaded from={reading}>
        {({ attention, figures }) => {
          const waiting = attention.toSorted(
            (a, b) => URGENCY.indexOf(a.tone) - URGENCY.indexOf(b.tone),
          );
          const numbers = figures.flatMap(({ value }) => value).filter(({ value }) => value !== 0);
          return (
            <Columns
              side={
                numbers.length > 0 && (
                  <Section title="At a glance">
                    <Rows of={numbers} keyOf={({ label, currency }) => `${label} ${currency}`}>
                      {(figure) => <FigureRow figure={figure} />}
                    </Rows>
                  </Section>
                )
              }
            >
              {client.demo && <Guide />}
              <Section title="Needs your attention">
                {waiting.length > 0 ? (
                  <Rows of={waiting} keyOf={({ ref, text }) => `${ref} ${text}`}>
                    {({ ref, text, detail, tone }) => (
                      <Row
                        to={ref}
                        mark={<KindIcon path={ref} isLate={tone === "bad"} />}
                        title={text}
                        about={detail}
                      />
                    )}
                  </Rows>
                ) : (
                  <Empty>You are all caught up. New items show up here automatically.</Empty>
                )}
              </Section>
            </Columns>
          );
        }}
      </Loaded>
    </Page>
  );
}

/** The icon the menu has for the same module, so the kind of thing is clear without a word for it. */
function KindIcon({ path, isLate }: { path: string; isLate: boolean }) {
  const Icon = allScreens.find(({ schema }) => schema.id === path.split("/")[0])?.icon ?? Briefcase;
  return <Icon className={isLate ? "late" : undefined} size={18} aria-hidden />;
}

function FigureRow({ figure }: { figure: Figure }) {
  const { company } = useApp();
  const { label, value, kind, path, currency = company.currency } = figure;
  const shown = {
    count: () => String(value),
    money: () => formatMoney(value, currency),
    hours: () => `${formatHundredths(value)} h`,
  }[kind]();
  return <Row to={path} title={<span className="figure">{label}</span>} end={<b>{shown}</b>} />;
}

function Guide() {
  const steps = baseApi.useQuery("guide", {}).data ?? [];
  if (steps.length === 0) return null;
  const isDone = steps.every(({ done }) => done);
  return (
    <Section title="Try it: follow one job">
      {isDone && (
        <p className="soft">
          You did every step. To go through them again, press Reset demo at the top of the page.
        </p>
      )}
      <Rows of={steps} keyOf={({ order }) => order}>
        {(step) => <GuideRow step={step} number={steps.indexOf(step) + 1} />}
      </Rows>
    </Section>
  );
}

function GuideRow({ step, number }: { step: GuideStep; number: number }) {
  if (!step.done) return <Row to={step.path} mark={number} title={step.text} />;
  return (
    <Row
      to={step.path}
      mark={<CircleCheck className="done" size={18} aria-label="Done" />}
      title={<span className="figure soft">{step.text}</span>}
    />
  );
}
