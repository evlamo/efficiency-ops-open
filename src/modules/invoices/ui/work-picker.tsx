import { Money, whole } from "../../../web/kit/index.ts";

export interface Work {
  ref: string;
  title: string;
  about: string;
  jobId: string | null;
  cents: number;
  blocked: string | null;
}

interface WorkPickerProps {
  work: readonly Work[];
  chosen: readonly string[];
  onChange(chosen: string[]): void;
}

/** Unbilled work with a box to tick for each piece. */
export function WorkPicker({ work, chosen, onChange }: WorkPickerProps) {
  const toggle = (ref: string, on: boolean) =>
    onChange(on ? [...chosen, ref] : chosen.filter((other) => other !== ref));
  return (
    <ul className="rows">
      {work.map(({ ref, title, about, cents, blocked }) => (
        <li key={ref}>
          <label className="row pick">
            <input
              type="checkbox"
              disabled={Boolean(blocked)}
              checked={!blocked && chosen.includes(ref)}
              onChange={(event) => toggle(ref, event.target.checked)}
            />
            <span className="row-text">
              <strong>{whole(title)}</strong>
              <span className="row-sub">{whole(about)}</span>
              {blocked && <span className="row-sub">{blocked}</span>}
            </span>
            {!blocked && (
              <span className="number">
                <Money cents={cents} />
              </span>
            )}
          </label>
        </li>
      ))}
    </ul>
  );
}
