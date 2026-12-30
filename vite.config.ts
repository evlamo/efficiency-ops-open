import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Two builds of the same screens: "demo" runs in the browser alone, "server" talks to src/server. */
export default defineConfig(({ mode }) => ({
  plugins: [react()],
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
