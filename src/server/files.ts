/* The built app, read into memory once. Only these files can ever be served. */
import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Brand } from "../core/account.ts";
import { PRODUCT } from "../web/product.ts";

export const APP_FOLDER = fileURLToPath(new URL("../../dist/server/", import.meta.url));

const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};
const PACKED = [".js", ".css"];

export interface AppFile {
  body: Buffer;
  type: string;
  /** The same, smaller, for browsers that ask for it. */
  packed?: Buffer;
}

export function readAppFiles(folder = APP_FOLDER): Map<string, AppFile> {
  let names: string[];
  try {
    names = readdirSync(folder, { recursive: true, encoding: "utf8" });
  } catch {
    throw new Error("The app is not built yet. Run: npm run build:app");
  }
  const files = new Map<string, AppFile>();
  for (const name of names) {
    const extension = extname(name);
    const type = TYPES[extension];
    if (!type) continue;
    const body = readFileSync(join(folder, name));
    const packed = PACKED.includes(extension) ? gzipSync(body) : undefined;
    files.set(`/${name.replaceAll("\\", "/")}`, { body, type, packed });
  }
  return files;
}

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", '"': "&quot;" };
const escapeText = (value: string) => value.replace(/[&<"]/g, (letter) => ESCAPES[letter] ?? "");

/** Puts the company in the browser tab before any script has run. */
export function brandPage(page: string, brand: Brand | null): string {
  const title = brand?.tabTitle || brand?.name || PRODUCT;
  return page
    .replace("<title>Loading</title>", () => `<title>${escapeText(title)}</title>`)
    .replace('href="data:,"', () => `href="${escapeText(brand?.icon || "data:,")}"`);
}
