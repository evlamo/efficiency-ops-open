import type { ReactNode } from "react";
import type { SchemaFacts } from "../core/contract.ts";

interface ModuleSwitchProps {
  schema: SchemaFacts;
  on: boolean;
  onChange(on: boolean): void;
  children?: ReactNode;
}

export function ModuleSwitch({ schema, on, onChange, children }: ModuleSwitchProps) {
  return (
    <div className="row module-switch">
      <label>
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          className="switch"
          checked={on}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="row-text">
          <strong>{schema.name}</strong>
          <span className="row-sub">{schema.summary}</span>
        </span>
      </label>
      {children}
    </div>
  );
}
