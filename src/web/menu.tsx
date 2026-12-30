import {
  Briefcase,
  History,
  type LucideIcon,
  Menu as MenuIcon,
  Settings,
  Sun,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { base } from "../core/base/schema.ts";
import { ROLE_NAMES } from "../core/roles.ts";
import { useApp } from "./app-context.ts";
import { useData } from "./data.tsx";
import { IconButton } from "./kit/index.ts";
import { Mark } from "./mark.tsx";
import { hrefTo } from "./router.ts";
import { allScreens } from "./screens.ts";

function BrandLink() {
  const { company } = useApp();
  return (
    <a className="brand" href={hrefTo("")}>
      <Mark brand={company} />
    </a>
  );
}

interface MenuEntry {
  path: string;
  name: string;
  icon: LucideIcon;
  waiting?: number;
}

function useEntries(): MenuEntry[] {
  const { modules, can, isOn } = useApp();
  const shown = allScreens.filter(({ schema }) => isOn(schema.id) && can(schema, "see"));
  const uses = (kind: "customers" | "jobs") =>
    shown.some(({ schema }) => schema.uses.includes(kind));
  const entries: (MenuEntry | false)[] = [
    { path: "", name: "Today", icon: Sun },
    ...shown.map(({ schema, icon }) => ({
      path: schema.id,
      name: schema.name,
      icon,
      waiting: modules.find(({ id }) => id === schema.id)?.waiting,
    })),
    uses("jobs") && { path: "jobs", name: "Jobs", icon: Briefcase },
    uses("customers") &&
      can(base, "customers") && { path: "customers", name: "Customers", icon: Users },
    can(base, "settings") && { path: "history", name: "History", icon: History },
    can(base, "settings") && { path: "settings", name: "Settings", icon: Settings },
  ];
  return entries.filter((entry) => entry !== false);
}

export function Menu({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  const { person } = useApp();
  const { client, said } = useData();
  const { account } = client;
  const entries = useEntries();
  const [first] = path.split("/");

  // biome-ignore lint/correctness/useExhaustiveDependencies: closes because the page changed
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  return (
    <header className="app-head">
      <div className="top-bar">
        <BrandLink />
        <div className="said" role="status">
          {said}
        </div>
        <IconButton label="Open the menu" aria-expanded={open} onClick={() => setOpen(true)}>
          <MenuIcon size={20} aria-hidden />
        </IconButton>
      </div>
      <div className={open ? "menu open" : "menu"}>
        <div className="menu-inner">
          <BrandLink />
          <div className="menu-close">
            <IconButton label="Close the menu" onClick={() => setOpen(false)}>
              <X size={20} aria-hidden />
            </IconButton>
          </div>
          <nav aria-label="Main">
            <ul>
              {entries.map(({ path: to, name, icon: Icon, waiting }) => (
                <li key={to}>
                  <a
                    href={hrefTo(to)}
                    aria-current={first === to ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={18} aria-hidden />
                    {name}
                    {Boolean(waiting) && (
                      <span className="waiting">
                        {waiting}
                        <span className="unseen"> waiting for you</span>
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="menu-foot">
            <div>
              <p>{person.name}</p>
              <p className="soft">{ROLE_NAMES[person.role]}</p>
            </div>
            <div className="menu-foot-row">
              <a href={hrefTo("about")}>About</a>
              {account && (
                <>
                  <a href={hrefTo("password")}>Password</a>
                  <button type="button" className="link" onClick={() => account.signOut()}>
                    Sign out
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
