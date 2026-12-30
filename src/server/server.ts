/* Puts the parts together. main.ts runs it, and the tests start their own. */
import { createServer, type Server } from "node:http";
import { createEngine } from "../core/engine.ts";
import { type Account, createAccount } from "./account.ts";
import { readBrandFile } from "./brand-file.ts";
import type { Config } from "./config.ts";
import { openData } from "./data.ts";
import { readAppFiles } from "./files.ts";
import { createHandler } from "./http.ts";
import { createLimiter } from "./limiter.ts";
import { createLogins } from "./logins.ts";
import { loadModules } from "./modules.ts";

export interface RunningServer {
  /** Where this computer reaches it. */
  url: string;
  account: Account;
  close(): Promise<void>;
}

const REQUEST_TIMEOUT_MS = 30_000;
/** How long a request that is still running may take when the server stops. */
const STOP_AFTER_MS = 2_000;

export async function startServer(
  config: Config,
  { clock = () => new Date(), files = readAppFiles() } = {},
): Promise<RunningServer> {
  const modules = await loadModules();
  const { db, storage } = openData(config.dataFolder, modules);
  const engine = createEngine({ modules, storage, clock });
  const logins = createLogins(db, clock);
  const limiter = createLimiter(clock);
  const brandFile = readBrandFile(config.dataFolder);
  const account = createAccount({ engine, storage, db, logins, limiter, brandFile });
  const handler = createHandler({ engine, account, logins, files, config });
  const server = createServer({ requestTimeout: REQUEST_TIMEOUT_MS }, handler);
  await listen(server, config);

  const address = server.address();
  const port = typeof address === "object" ? address?.port : config.port;
  let closing: Promise<void> | undefined;
  return {
    url: `http://localhost:${port}`,
    account,
    close() {
      closing ??= stop(server).then(() => db.close());
      return closing;
    },
  };
}

/** Browsers open connections they never use, so waiting for all of them could take forever. */
async function stop(server: Server): Promise<void> {
  const stopped = new Promise((resolve) => server.close(resolve));
  server.closeIdleConnections();
  const timer = setTimeout(() => server.closeAllConnections(), STOP_AFTER_MS);
  await stopped;
  clearTimeout(timer);
}

function listen(server: Server, { port, host }: Config): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      const inUse = error.code === "EADDRINUSE";
      reject(inUse ? new Error(`Port ${port} is in use. Choose another one with PORT.`) : error);
    });
    server.listen(port, host, resolve);
  });
}
