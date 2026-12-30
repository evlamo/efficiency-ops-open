import { useId } from "react";

interface SearchProps {
  /** What it looks through, such as "Find a customer". */
  label: string;
  value: string;
  onChange: (value: string) => void;
}

/** Narrows down the list under it while typing. */
export function Search({ label, value, onChange }: SearchProps) {
  const id = useId();
  return (
    <div className="search">
      <label className="unseen" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="input"
        type="search"
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
