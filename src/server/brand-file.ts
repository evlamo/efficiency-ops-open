/* data/brand.json: the look of the first company, before it exists. docs/branding.md shows one. */
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import type { Brand } from "../core/account.ts";
import { companyInput } from "../core/base/tables.ts";
import { check } from "../core/fields.ts";
import { Refusal } from "../core/refusal.ts";

const { name, color, logo, logoDark, tabTitle, icon } = companyInput;
const SHAPE = { name, color, logo, logoDark, tabTitle, icon };
const PICTURES = ["logo", "logoDark", "icon"];
const TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

/** A picture is given as the name of a file next to brand.json. */
function readPicture(folder: string, fileName: string): string {
  const type = TYPES[extname(fileName).toLowerCase()];
  if (!type) throw new Error(`"${fileName}" must be a PNG, JPEG or WebP picture.`);
  return `data:${type};base64,${readFileSync(join(folder, fileName)).toString("base64")}`;
}

export function readBrandFile(folder: string): Partial<Brand> {
  const file = join(folder, "brand.json");
  if (!existsSync(file)) return {};
  try {
    const given: Record<string, unknown> = JSON.parse(readFileSync(file, "utf8"));
    const unknown = Object.keys(given).find((key) => !Object.hasOwn(SHAPE, key));
    if (unknown) throw new Error(`"${unknown}" is not one of ${Object.keys(SHAPE).join(", ")}.`);
    for (const key of PICTURES) {
      if (typeof given[key] === "string") given[key] = readPicture(folder, given[key]);
    }
    return check(SHAPE, { color: color.initial, ...given });
  } catch (error) {
    const problems = error instanceof Refusal ? JSON.stringify(error.fields) : String(error);
    throw new Error(`${file} could not be used: ${problems}`);
  }
}
