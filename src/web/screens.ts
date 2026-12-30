/* What a module gives the browser: its pages. See docs/adding-a-module.md. */
import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";
import type { SchemaFacts } from "../core/contract.ts";

export interface PageProps {
  /** The ":id" part of the address, or "" when the page has none. */
  id: string;
  /** What follows the "?" in the address. */
  params: URLSearchParams;
}

export interface Screens {
  schema: SchemaFacts;
  icon: LucideIcon;
  /** By address inside the module: "" is the first page, then "new", ":id", ":id/edit". */
  pages: Readonly<Record<string, ComponentType<PageProps>>>;
}

export function defineScreens(screens: Screens): Screens {
  return screens;
}

const found = import.meta.glob<Screens>("../modules/*/ui.tsx", { eager: true, import: "default" });

/** Screens of every module, in menu order. */
export const allScreens: readonly Screens[] = Object.values(found).sort(
  (a, b) => a.schema.order - b.schema.order,
);
