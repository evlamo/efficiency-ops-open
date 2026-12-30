import { LinkButton } from "../../../web/kit/index.ts";
import "./steps.css";

interface StepsProps {
  /** What one step is. Read aloud, and short enough on screen without it. */
  by: "day" | "week";
  /** Addresses. */
  previous: string;
  /** Left out while it is already on screen. */
  now: string | undefined;
  next: string;
}

/** Back and on stay in their place, so a thumb can press again. The way to today comes after. */
export function Steps({ by, previous, now, next }: StepsProps) {
  const unit = <span className="unseen"> {by}</span>;
  return (
    <div className="actions steps">
      <LinkButton to={previous}>Previous{unit}</LinkButton>
      <LinkButton to={next}>Next{unit}</LinkButton>
      {now && (
        <LinkButton to={now} look="quiet">
          Today
        </LinkButton>
      )}
    </div>
  );
}
