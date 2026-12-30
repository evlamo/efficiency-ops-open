import { hrefTo } from "../router.ts";

export interface Tab {
  /** Address, such as "jobs?show=done". */
  to: string;
  name: string;
  count?: number;
}

/** Links between the parts of one page. The address keeps the choice, so the back button works. */
export function Tabs(props: { label: string; tabs: readonly Tab[]; current: string }) {
  return (
    <nav className="tabs" aria-label={props.label}>
      {props.tabs.map(({ to, name, count }) => (
        <a key={to} href={hrefTo(to)} aria-current={to === props.current ? "page" : undefined}>
          {name}
          {count !== undefined && <span className="soft small">{count}</span>}
        </a>
      ))}
    </nav>
  );
}
