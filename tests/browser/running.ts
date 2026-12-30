/* Starts the real programs for the browser tests, and stops them. */
import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const PORT = process.env.TEST_PORT ?? "4360";
export const SERVER = `http://localhost:${PORT}`;
/** In a folder, like on a page that belongs to a larger website. */
export const DEMO = `${SERVER}/efficiency-ops/`;

export interface Running {
  /** What it printed so far. */
  output(): string;
  stop(): Promise<void>;
}

async function run(args: string[], env: object, ready: RegExp): Promise<Running> {
  const child: ChildProcess = spawn(process.execPath, args, { env: { ...process.env, ...env } });
  let printed = "";
  const ended = once(child, "exit");
  const stop = async () => {
    child.kill("SIGTERM");
    await ended;
  };
  await new Promise<void>((resolve, reject) => {
    const slow = setTimeout(() => {
      reject(new Error(`It did not start in time:\n${printed}`));
      stop();
    }, 15_000);
    const read = (part: Buffer) => {
      printed += part;
      if (!ready.test(printed)) return;
      clearTimeout(slow);
      resolve();
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    ended.then(() => reject(new Error(`It stopped by itself:\n${printed}`)));
  });
  return { output: () => printed, stop };
}

export const startServer = (dataFolder: string) =>
  run(["src/server/main.ts"], { PORT, DATA_FOLDER: dataFolder }, /Running at .*\n(Open it.*\n)?/);

export const startDemo = () =>
  run(
    [
      "node_modules/vite/bin/vite.js",
      ...["preview", "--mode", "demo", "--base", "/efficiency-ops/"],
      ...["--port", PORT, "--strictPort"],
    ],
    { NO_COLOR: "1" },
    /Local:/,
  );

/** Fails the test when the page writes an error, or an accessibility check finds a fault. */
export function watch(page: Page): { problems: string[]; check(): Promise<void> } {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  return {
    problems,
    async check() {
      const { violations } = await new AxeBuilder({ page }).analyze();
      const found = violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`);
      expect([...found, ...problems], page.url()).toEqual([]);
    },
  };
}
