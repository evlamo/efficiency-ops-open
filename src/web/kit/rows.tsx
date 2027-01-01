import { ChevronRight } from "lucide-react";
import type { Key, ReactNode } from "react";
import type { RecordSummary } from "../../core/links.ts";
import { hrefTo } from "../router.ts";
import { useDayText } from "./dates.ts";
import { Badge } from "./feedback.tsx";
import { Money } from "./money.tsx";
import { whole } from "./whole.tsx";

interface RowProps {
  /** Address of the record. The row then shows an arrow. Without one it is only read. */
  to?: string;
  /** A small icon in front, for lists that mix kinds of things. */
  mark?: ReactNode;
  title: ReactNode;
  about?: ReactNode;
  state?: ReactNode;
  /** An amount or a date, lined up on the right. */
  end?: ReactNode;
}

export function Row({ to, mark, title, about, state, end }: RowProps) {
  const content = (
    <>
      {mark && <span className="row-mark">{mark}</span>}
      <span className="row-text">
        <strong>{whole(title)}</strong>
        {about && <span className="row-sub">{whole(about)}</span>}
      </span>
      {state && <span className="row-state">{state}</span>}
      {end !== undefined && <span className="row-end number">{end}</span>}
      {to !== undefined && <ChevronRight className="row-go" size={16} aria-hidden />}
    </>
  );
  return to === undefined ? (
    <div className="row">{content}</div>
  ) : (
    <a className="row" href={hrefTo(to)}>
      {content}
    </a>
  );
}

interface RowsProps<T> {
  of: readonly T[];
  keyOf: (item: T) => Key;
  children: (item: T) => ReactNode;
}

export function Rows<T>({ of, keyOf, children }: RowsProps<T>) {
  return (
    <div className="rows">
      <ul>
        {of.map((item) => (
          <li key={keyOf(item)}>{children(item)}</li>
        ))}
      </ul>
    </div>
  );
}

/** Records of any module, as its "related" and "describe" lists give them. */
export function RecordRows({ of }: { of: readonly RecordSummary[] }) {
  const dayText = useDayText();
  return (
    <Rows of={of} keyOf={(record) => record.ref}>
      {(record) => (
        <Row
          to={record.ref}
          title={record.title}
          about={record.day && dayText(record.day)}
          state={<Badge tone={record.tone}>{record.state}</Badge>}
          end={
            record.amountCents === undefined ? (
              record.note
            ) : (
              <Money cents={record.amountCents} currency={record.currency} />
            )
          }
        />
      )}
    </Rows>
  );
}
