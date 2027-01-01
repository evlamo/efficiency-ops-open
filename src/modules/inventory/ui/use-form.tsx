import { Plus } from "lucide-react";
import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { choice, findProblems } from "../../../core/fields.ts";
import { parseHundredths } from "../../../core/money.ts";
import { useApp } from "../../../web/app-context.ts";
import { useCheckSave } from "../../../web/data.tsx";
import { CancelContext, findKept, useKeeping, useKeptName } from "../../../web/kept.ts";
import {
  BackAgain,
  Button,
  Empty,
  FieldControl,
  LinkButton,
  Loaded,
  Page,
  ProblemNotice,
  SaveButton,
  SavingFields,
} from "../../../web/kit/index.ts";
import { goInstead } from "../../../web/router.ts";
import type { PageProps } from "../../../web/screens.ts";
import { countOf } from "../rules.ts";
import { inventory, usedPart, useInput } from "../schema.ts";
import { inventoryApi } from "./api.ts";
import { useParts } from "./inventory-page.tsx";

type Part = NonNullable<ReturnType<typeof useParts>["data"]>[number];

/** Where this was opened from, which is also where it goes back to. */
function cameFrom(params: URLSearchParams): { to: string; label: string } {
  const [jobId, partId] = [params.get("job"), params.get("part")];
  if (jobId) return { to: `jobs/${jobId}`, label: "Job" };
  return partId
    ? { to: `inventory/${partId}`, label: "Part" }
    : { to: "inventory", label: "Inventory" };
}

export function UseForm({ params }: PageProps) {
  const reading = useParts();
  const back = cameFrom(params);
  return (
    <Page title="Use parts" back={back} narrow>
      <Loaded from={reading}>
        {(all) => {
          const parts = all.filter(({ active }) => active);
          return parts.length > 0 ? (
            <TakeParts
              parts={parts}
              jobId={params.get("job") ?? ""}
              partId={params.get("part") ?? ""}
              backTo={back.to}
            />
          ) : (
            <Empty action={<LinkButton to={back.to}>Go back</LinkButton>}>
              There are no parts to use yet.
            </Empty>
          );
        }}
      </Loaded>
    </Page>
  );
}

const CHARGE_ON_TOP = {
  ...useInput.charge,
  hint: "The fixed price of this job covers parts. Check this box to bill these parts on top of it.",
};

interface Line {
  id: string;
  partId: string;
  /** As it was typed. */
  quantity: string;
}

const newLine = (partId = ""): Line => ({ id: crypto.randomUUID(), partId, quantity: "1" });

/** What is there again when the same person comes back to the form. */
interface Kept {
  jobId: string;
  chosen: boolean | null;
  lines: Line[];
}

interface TakePartsProps {
  parts: Part[];
  jobId: string;
  partId: string;
  backTo: string;
}

/** Not a <Form>, because that one only knows lists of priced lines. */
function TakeParts({ parts, backTo, ...start }: TakePartsProps) {
  const { can } = useApp();
  const take = inventoryApi.useAction("use", "Parts used");
  const form = useRef<HTMLFormElement>(null);
  const keptName = useKeptName("Use parts");
  const [kept] = useState(() => findKept<Kept>(keptName));
  const [isBack, setIsBack] = useState(Boolean(kept));
  const [jobId, setJobId] = useState(kept?.jobId ?? start.jobId);
  const job = inventoryApi.useQuery("job", { jobId: jobId || null });
  // Until someone chooses: parts are charged, unless a fixed price already pays for them.
  const [chosen, setCharge] = useState<boolean | null>(kept?.chosen ?? null);
  const isOffice = can(inventory, "manage");
  const charge = chosen ?? (!isOffice || job.data?.fixedPrice === false);
  const [firstLines] = useState(() => {
    const isOffered = parts.some(({ id }) => id === start.partId);
    return [newLine(isOffered ? start.partId : "")];
  });
  const [lines, setLines] = useState(kept?.lines ?? firstLines);
  const check = useCheckSave();
  const isTouched = lines !== firstLines || chosen !== null || jobId !== start.jobId;
  const {
    save,
    form: writing,
    forget,
  } = useKeeping(keptName, { jobId, chosen, lines } satisfies Kept, isTouched, empty);
  function cancel() {
    forget();
    if (save) void check(save, true);
  }
  const [problems, setProblems] = useState<Record<string, string>>({});

  /** The office must see what it charges before it can send it. */
  const isUnsure = isOffice && jobId !== "" && !job.data;

  type Find = (box: HTMLFormElement) => HTMLElement | null | undefined;
  const next = useRef<Find | null>(null);
  const focusOn = (find: Find) => {
    next.current = find;
  };
  // As the change appears, not a frame later: by then someone may be typing elsewhere.
  useLayoutEffect(() => {
    const find = next.current;
    next.current = null;
    if (find && form.current) find(form.current)?.focus();
  });

  /** Adding or removing a line leaves the keyboard on the last part. */
  function changeLines(next: Line[]) {
    setLines(next);
    setProblems({});
    focusOn((box) => [...box.querySelectorAll<HTMLElement>("fieldset select")].at(-1));
  }

  function changeLine(id: string, values: Partial<Line>) {
    setLines(lines.map((line) => (line.id === id ? { ...line, ...values } : line)));
    setProblems({});
  }

  function empty() {
    setIsBack(false);
    setJobId(start.jobId);
    setCharge(null);
    setLines(firstLines);
    setProblems({});
  }

  function clear() {
    cancel();
    empty();
    focusOn((box) => box.querySelector<HTMLElement>("select"));
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const input = {
      jobId,
      charge,
      parts: lines.map(({ partId, quantity }) => ({
        partId,
        // What is not a number stays as it was typed, and the check below says what is wrong.
        quantity: parseHundredths(quantity) ?? (quantity as unknown as number),
      })),
    };
    const found = findProblems(useInput, input);
    setProblems(found);
    if (Object.keys(found).length > 0) {
      focusOn((box) => box.querySelector<HTMLElement>("[aria-invalid=true]"));
    } else if (
      await take.run(input, undefined, {
        ...writing,
        entry: true,
        detail: lines
          .map((line) => `${line.quantity} ${parts.find((p) => p.id === line.partId)?.name}`)
          .join(", "),
      })
    ) {
      forget();
      goInstead(backTo);
    }
  }

  return (
    <form className="form" ref={form} onSubmit={send} noValidate>
      <SavingFields busy={take.busy}>
        {(isBack || save?.answer) && <BackAgain onClear={clear} save={save} />}
        <ProblemNotice of={[take]} back={isBack} />
        <FieldControl
          field={useInput.jobId}
          value={jobId}
          onChange={(value) => {
            setJobId(String(value));
            setCharge(null);
            setProblems({});
          }}
          problem={problems.jobId}
        />
        {lines.map((line, index) => (
          <fieldset key={line.id}>
            <legend className="unseen">Part {index + 1}</legend>
            <PartLine
              parts={parts}
              line={line}
              onChange={(values) => changeLine(line.id, values)}
              onRemove={
                lines.length > 1
                  ? () => changeLines(lines.filter(({ id }) => id !== line.id))
                  : undefined
              }
              partProblem={problems[`parts.${index}.partId`]}
              quantityProblem={problems[`parts.${index}.quantity`]}
            />
          </fieldset>
        ))}
        {problems.parts && <p className="problem">{problems.parts}</p>}
        <div>
          <Button onClick={() => changeLines([...lines, newLine()])}>
            <Plus size={16} aria-hidden /> Add another part
          </Button>
        </div>
        {isOffice && jobId && (
          <Loaded from={job}>
            {(found) => (
              <FieldControl
                field={found?.fixedPrice ? CHARGE_ON_TOP : useInput.charge}
                value={charge}
                onChange={(value) => setCharge(value === true)}
              />
            )}
          </Loaded>
        )}
      </SavingFields>
      <div className="actions">
        <SaveButton type="submit" look="main" busy={take.busy} disabled={isUnsure}>
          Use parts
        </SaveButton>
        <CancelContext value={{ forget: cancel, busy: take.busy }}>
          <LinkButton to={backTo}>Cancel</LinkButton>
        </CancelContext>
      </div>
    </form>
  );
}

interface PartLineProps {
  parts: Part[];
  line: Line;
  onChange(values: Partial<Line>): void;
  onRemove?: () => void;
  partProblem?: string;
  quantityProblem?: string;
}

function PartLine(props: PartLineProps) {
  const { parts, line, onChange, onRemove, partProblem, quantityProblem } = props;
  const names = parts
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name }) => [id, name]);
  const partField = choice("Part", { "": "Pick one", ...Object.fromEntries(names) }, "");
  // Not beside the name, because a long name would push it out of the box.
  const part = parts.find(({ id }) => id === line.partId);
  const hint = part && `${countOf(part.onHand, part)} left`;
  return (
    <div className="fields">
      <FieldControl
        field={partField}
        value={line.partId}
        onChange={(value) => onChange({ partId: String(value) })}
        problem={partProblem}
      />
      <FieldControl
        field={{ ...usedPart.quantity, hint }}
        value={line.quantity}
        onChange={(value) => onChange({ quantity: String(value) })}
        problem={quantityProblem}
      />
      {onRemove && (
        <div className="field wide">
          <div>
            <Button look="quiet" onClick={onRemove}>
              Remove this part
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
