import type { FormEvent } from "react";
import { findProblems, money, optional } from "../../core/fields.ts";
import { formatMoney, parseHundredths, sum } from "../../core/money.ts";
import { useApp } from "../app-context.ts";
import { baseApi } from "../base-api.ts";
import {
  BackAgain,
  Card,
  Loaded,
  ProblemNotice,
  Row,
  Rows,
  SaveButton,
  SavedNow,
  Section,
  useDraft,
  WithCurrency,
} from "../kit/index.ts";
import { SavingFields } from "../kit/saving-fields.tsx";
import { replaceInitialZero } from "../kit/zero.ts";
import { allScreens } from "../screens.ts";
import { SettingsPage } from "./settings-page.tsx";

interface Tool {
  /** What the saved amount is kept under. Never change it, or the amount is lost. */
  kind: string;
  /** What people read, when that is not the same. */
  label?: string;
  /** The module that does this work here, or null when nothing here does. */
  moduleId: string | null;
  /** What it does not do, or why it does not replace the tool. */
  note: string;
}

const TOOLS: readonly Tool[] = [
  { kind: "Sales and quotes", moduleId: "pipeline", note: "Partly. It does not send email." },
  { kind: "Scheduling", moduleId: "scheduling", note: "Partly. No phone app and no reminders." },
  { kind: "Time tracking", moduleId: "time", note: "Partly. No live timer or location tracking." },
  {
    kind: "Expense claims",
    label: "Expense reports",
    moduleId: "expenses",
    note: "Partly. No company cards.",
  },
  {
    kind: "Approval forms",
    moduleId: "approvals",
    note: "Fully, for simple yes\u00a0or\u00a0no requests.",
  },
  { kind: "Invoicing", moduleId: "invoices", note: "Partly. It takes no online payments." },
  {
    kind: "Stock keeping",
    label: "Inventory",
    moduleId: "inventory",
    note: "Partly. One location, no barcode scanner.",
  },
  { kind: "Contract reminders", moduleId: "renewals", note: "Fully, for dates and yearly cost." },
  { kind: "Bookkeeping", moduleId: null, note: "Not at all. Keep the one you have." },
  { kind: "Payroll", moduleId: null, note: "Not at all. Keep the one you have." },
];

const RUNNING: readonly Tool[] = [
  { kind: "Hosting", moduleId: null, note: "The computer or server it runs on." },
  {
    kind: "Your time",
    moduleId: null,
    note: "Hours spent on updates, backups and questions, times what an hour of your time is worth.",
  },
];

const isHere = ({ moduleId }: Tool) =>
  moduleId === null || allScreens.some(({ schema }) => schema.id === moduleId);

/** What was typed per month, by kind of tool. */
type Typed = Readonly<Record<string, string>>;

const MOST_CENTS = 10_000_000;

const AMOUNT = optional(money("Per month"));
const PER_MONTH = Object.fromEntries([...TOOLS, ...RUNNING].map(({ kind }) => [kind, AMOUNT]));

/** Cents a month, 0 when nothing was typed, or null when it is no amount to pay. */
function monthOf(typed = ""): number | null {
  if (typed.trim() === "") return 0;
  const cents = parseHundredths(typed);
  return cents !== null && cents >= 0 && cents <= MOST_CENTS ? cents : null;
}

/** What to say about an amount that monthOf cannot use. A comma is explained as in every other form. */
function problemWith(typed = ""): string {
  const range = "Enter an amount from 0 to 100,000, such as 49.90.";
  if (parseHundredths(typed) !== null) return range;
  return findProblems({ amount: AMOUNT }, { amount: typed }).amount ?? range;
}

const yearOf = (typed: Typed, tools: readonly Tool[]) =>
  sum(tools.map(({ kind }) => (monthOf(typed[kind]) ?? 0) * 12));

export function CostsPage() {
  const reading = baseApi.useQuery("costs", {});
  return (
    <SettingsPage tab="costs">
      <p className="soft">
        Enter what you pay per month to see the cost per year. The note under each tool says how
        much of it this software could replace. Prices of other tools are not listed, because they
        change and yours may be different.
      </p>
      <Loaded from={reading}>
        {({ rows, version }) => (
          <Costs
            version={version}
            start={Object.fromEntries(
              rows.map(({ kind, yearlyCents }) => [kind, Math.round(yearlyCents / 12)]),
            )}
          />
        )}
      </Loaded>
    </SettingsPage>
  );
}

interface CostsProps {
  /** Cents a month, by kind of tool. */
  start: Readonly<Record<string, number>>;
  version: number;
}

function Costs({ start, version }: CostsProps) {
  const { currency } = useApp().company;
  const save = baseApi.useAction("saveCosts", "Saved");
  const typing = useDraft({ shape: PER_MONTH, start, version, problem: save.problem });
  const typed = typing.draft as Typed;
  const tools = TOOLS.filter(isHere);
  const year = (list: readonly Tool[]) => formatMoney(yearOf(typed, list), currency);

  const rows = [...tools, ...RUNNING]
    .map((tool) => ({ kind: tool.kind, yearlyCents: yearOf(typed, [tool]) }))
    .filter(({ yearlyCents }) => yearlyCents > 0);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const wrong = event.currentTarget.querySelector<HTMLElement>("[aria-invalid=true]");
    if (wrong) return wrong.focus();
    const saved = typing.sending();
    if (
      await save.run({ rows, version: Number(typing.version) }, typing.currency, {
        ...typing.form,
        detail: rows
          .map((r) => `${r.kind}: ${formatMoney(r.yearlyCents / 12, currency)} per month`)
          .join(", "),
      })
    )
      saved();
  }

  const list = { typed, savedNow: typing.savedNow, onChange: typing.change };
  return (
    <form className="stack" onSubmit={send} noValidate>
      <SavingFields busy={save.busy}>
        <Section title="The tools you pay for" action={<PerMonth />}>
          <CostList tools={tools} {...list} />
        </Section>
        <Section title="What this costs to run" action={<PerMonth />}>
          <CostList tools={RUNNING} {...list} />
        </Section>
        <Card>
          <dl className="totals">
            <dt>All your tools, per year</dt>
            <dd>{year(tools)}</dd>
            <dt>What this could replace, per year</dt>
            <dd>{year(tools.filter(({ moduleId }) => moduleId !== null))}</dd>
            <dt>Running this, per year</dt>
            <dd>{year(RUNNING)}</dd>
          </dl>
        </Card>
        {typing.isBack && <BackAgain onClear={typing.clear} save={typing.save} settings />}
        <ProblemNotice of={[save]} back={typing.isBack} />
      </SavingFields>
      <div className="actions">
        <SaveButton type="submit" look="main" busy={save.busy}>
          Save
        </SaveButton>
      </div>
    </form>
  );
}

const PerMonth = () => <span className="small soft">Per month</span>;

interface CostListProps {
  tools: readonly Tool[];
  typed: Typed;
  /** What someone else saved where something else was typed. */
  savedNow: Readonly<Record<string, unknown>>;
  onChange(kind: string, value: string): void;
}

function CostList({ tools, typed, savedNow, onChange }: CostListProps) {
  return (
    <Rows of={tools} keyOf={({ kind }) => kind}>
      {({ kind, label = kind, note }) => {
        const isWrong = monthOf(typed[kind]) === null;
        return (
          <Row
            title={label}
            about={
              isWrong ? (
                <span className="problem">{problemWith(typed[kind])}</span>
              ) : (
                <>
                  {note}
                  {kind in savedNow && <SavedNow field={AMOUNT} value={savedNow[kind]} />}
                </>
              )
            }
            end={
              <WithCurrency>
                <input
                  ref={replaceInitialZero}
                  className="input number amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  aria-label={`${label}, per month`}
                  aria-invalid={isWrong || undefined}
                  value={typed[kind] ?? ""}
                  onChange={(event) => onChange(kind, event.target.value)}
                />
              </WithCurrency>
            }
          />
        );
      }}
    </Rows>
  );
}
