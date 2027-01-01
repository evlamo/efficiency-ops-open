import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const TITLE = "Efficiency Ops: free, open source office software for small service companies";
const DESCRIPTION =
  "Try it with a made-up company, without an account. Quotes, scheduling, hours, expenses, invoices, parts and renewals. Turn on only what you need. Free and open source.";
const ADDRESS = "https://evlamo.github.io/efficiency-ops-open/";

/**
 * What a search engine or a link preview shows about the demo. A company's own install gets none
 * of this: its page only has its own name.
 */
const aboutTheDemo: Plugin = {
  name: "about-the-demo",
  transformIndexHtml(page) {
    const about = { "og:title": TITLE, "og:description": DESCRIPTION, "og:type": "website" };
    const picture = { "og:url": ADDRESS, "og:image": `${ADDRESS}preview.png` };
    const size = { "og:image:width": "1200", "og:image:height": "630" };
    const named = { description: DESCRIPTION, "twitter:card": "summary_large_image" };
    const tag = (kind: string) => (entry: [string, string]) => ({
      tag: "meta",
      attrs: { [kind]: entry[0], content: entry[1] },
      injectTo: "head" as const,
    });
    return {
      html: page.replace("<title>Loading</title>", `<title>${TITLE}</title>`),
      tags: [
        ...Object.entries(named).map(tag("name")),
        ...Object.entries({ ...about, ...picture, ...size }).map(tag("property")),
      ],
    };
  },
  generateBundle() {
    const source = readFileSync(new URL("src/web/demo/preview.png", import.meta.url));
    this.emitFile({ type: "asset", fileName: "preview.png", source });
  },
};

/** Two builds of the same screens: "demo" runs in the browser alone, "server" talks to src/server. */
export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === "demo" && aboutTheDemo],
  // Relative addresses let the demo work from any folder. The server always serves from "/".
  base: mode === "demo" ? "./" : "/",
  build: {
    outDir: `dist/${mode}`,
    emptyOutDir: true,
    // Browsers that know light-dark(). For older ones it would be rewritten in a way that
    // breaks paper, which stays white in dark mode.
    target: ["chrome123", "edge123", "firefox120", "safari17.5"],
  },
}));
