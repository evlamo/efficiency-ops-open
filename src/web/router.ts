/*
 * Addresses after the "#", such as "#/pipeline/abc". They work on any web
 * server and from any folder, so the demo can live anywhere.
 */
import { useSyncExternalStore } from "react";

export interface Route {
  /** "pipeline/abc/edit" */
  path: string;
  params: URLSearchParams;
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export function useRoute(): Route {
  const address = useSyncExternalStore(subscribe, () => window.location.hash);
  const [path = "", search = ""] = address.replace(/^#?\/*/, "").split("?");
  return { path: path.replace(/\/$/, ""), params: new URLSearchParams(search) };
}

export function hrefTo(path: string): string {
  return `#/${path}`;
}

export function go(path: string): void {
  window.location.hash = `/${path}`;
}

/** Like go, but the back button skips the page being left, such as a form that was just saved. */
export function goInstead(path: string): void {
  window.location.replace(hrefTo(path));
}

/**
 * Finds the page for "abc/edit" among patterns such as "", "new", ":id" and
 * ":id/edit". Exact words win over ":id".
 */
export function matchPage<P>(
  pages: Readonly<Record<string, P>>,
  path: string,
): { page: P; id: string } | null {
  const exact = Object.hasOwn(pages, path) ? pages[path] : undefined;
  if (exact) return { page: exact, id: "" };
  const [id = "", ...rest] = path.split("/");
  const pattern = [":id", ...rest].join("/");
  const page = Object.hasOwn(pages, pattern) ? pages[pattern] : undefined;
  return page && id ? { page, id: decodeURIComponent(id) } : null;
}
