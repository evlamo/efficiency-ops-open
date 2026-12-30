/*
 * Turns a company's accent color into tokens that stay readable. Its hue is
 * kept and its lightness moved until text reaches a contrast of 4.5 to 1.
 */

type Rgb = [number, number, number];

/** The strictest backgrounds the accent is read on: --sunken in tokens.css, light and dark. */
const LIGHT_PAGE = "#eceef1";
const DARK_PAGE = "#24282c";
const WHITE = "#ffffff";
const BLACK = "#111315";
const ENOUGH = 4.5;

function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = toRgb(hex).map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Mixes in white or black, a little at a time, until the color can be read on the background. */
function readableOn(color: string, background: string, toward: string): string {
  const [from, to] = [toRgb(color), toRgb(toward)];
  for (let share = 0; share < 1; share += 0.02) {
    const mixed = toHex(from.map((part, i) => part + ((to[i] ?? 0) - part) * share) as Rgb);
    if (contrast(mixed, background) >= ENOUGH) return mixed;
  }
  return toward;
}

export interface AccentTokens {
  accent: string;
  accentInk: string;
  accentText: string;
}

function tokensFor(color: string, page: string, toward: string): AccentTokens {
  const accentInk = contrast(color, WHITE) >= contrast(color, BLACK) ? WHITE : BLACK;
  const accent = readableOn(color, accentInk, accentInk === WHITE ? BLACK : WHITE);
  return { accent, accentInk, accentText: readableOn(color, page, toward) };
}

export function accentTokens(color: string): { light: AccentTokens; dark: AccentTokens } {
  const dark = tokensFor(color, DARK_PAGE, WHITE);
  return {
    light: tokensFor(color, LIGHT_PAGE, BLACK),
    // On a dark page the readable version is also the better button.
    dark: { ...dark, ...tokensFor(dark.accentText, DARK_PAGE, WHITE) },
  };
}

export interface Brand {
  name: string;
  logo: string;
  logoDark: string;
  color: string;
  tabTitle: string;
  icon: string;
}

/** Also used on its own, for the screens before the company is known. */
export function applyAccent(color: string): void {
  const { light, dark } = accentTokens(color);
  const { style } = document.documentElement;
  style.setProperty("--accent", `light-dark(${light.accent}, ${dark.accent})`);
  style.setProperty("--accent-ink", `light-dark(${light.accentInk}, ${dark.accentInk})`);
  style.setProperty("--accent-text", `light-dark(${light.accentText}, ${dark.accentText})`);
}

/** Applies a company's brand to the whole page, the browser tab included. */
export function applyBrand(brand: Brand): void {
  applyAccent(brand.color);
  document.title = brand.tabTitle || brand.name;
  const icon = document.querySelector<HTMLLinkElement>("link[rel=icon]");
  if (icon) icon.href = brand.icon || "data:,";
}
