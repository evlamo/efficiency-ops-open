/* The commands: start, backup, restore, reset-link and add-company. */
import { createEngine, randomId, type Who } from "../core/engine.ts";
import { check, email, text } from "../core/fields.ts";
import { Refusal } from "../core/refusal.ts";
import { type Config, readConfig } from "./config.ts";
import { backUp, backupFailed, hasData, openData, openFile, restore } from "./data.ts";
import { createLogins } from "./logins.ts";
import { loadModules } from "./modules.ts";
import { startServer } from "./server.ts";

const THIS_COMPUTER = ["127.0.0.1", "::1", "localhost"];

async function start(config: Config): Promise<void> {
  const { url, account, close } = await startServer(config);
  const address = config.publicUrl || url;
  console.log(`Data is kept in ${config.dataFolder}`);
  console.log(`Running at ${address}`);
  if (account.needsSetup()) {
    console.log(`Open it to set up your company. Setup code: ${account.setupCode}`);
  }
  if (!THIS_COMPUTER.includes(config.host) && !config.publicUrl.startsWith("https:")) {
    console.log(
      "Other computers can reach this server. Without HTTPS, passwords can be read on the way.",
    );
  }
  const stop = () => close().then(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

function backup({ dataFolder }: Config): void {
  if (!hasData(dataFolder)) throw new Error(`There is no data in ${dataFolder} yet.`);
  let db: ReturnType<typeof openFile>;
  try {
    db = openFile(dataFolder);
  } catch (error) {
    backupFailed(error, dataFolder);
  }
  try {
    console.log(`Saved a copy to ${backUp(db, dataFolder)}`);
  } finally {
    db.close();
  }
}

function restoreCopy({ dataFolder }: Config, [copy]: string[]): void {
  if (!copy) throw new Error("Name the backup to restore: npm run restore -- data/backups/...db");
  const kept = restore(dataFolder, copy);
  console.log(`Restored ${copy}. Everyone has to sign in again.`);
  if (kept) console.log(`The data it replaced is kept in ${kept}`);
}

const usual = (config: Config) => config.publicUrl || `http://localhost:${config.port}`;

function printLink(config: Config, token: string): void {
  console.log(`${usual(config)}/#/join/${token}`);
  console.log("It works once, for three days, and lets that person choose a password.");
}

/** For an owner who forgot their password. */
async function resetLink(config: Config, [address = ""]: string[]): Promise<void> {
  const { db, storage } = openData(config.dataFolder, await loadModules());
  const logins = createLogins(db, () => new Date());
  const people = logins.peopleWith(address);
  if (people.length === 0) console.error("No one with access uses this email.");
  for (const who of people) {
    console.log(`For ${storage.find(who.companyId, "base_company", "company")?.name}:`);
    printLink(config, logins.makeLink(who));
  }
  process.exitCode = people.length === 0 ? 1 : 0;
  db.close();
}

async function addCompany(config: Config, [company, name, address]: string[]): Promise<void> {
  const shape = { company: text("Company"), name: text("Owner"), email: email("Email") };
  const given = check(shape, { company, name, email: address });
  const modules = await loadModules();
  const { db, storage } = openData(config.dataFolder, modules);
  const who: Who = createEngine({ modules, storage }).createCompany(randomId(), {
    company: { name: given.company },
    owner: { name: given.name, email: given.email },
    modules: [],
  });
  console.log(`Added ${given.company}. Send this to ${given.name}:`);
  printLink(config, createLogins(db, () => new Date()).makeLink(who));
  db.close();
}

const HELP = `Commands:
  npm start                                              start the server
  npm run backup                                         save a copy of the data
  npm run restore -- data/backups/NAME.db                put a copy back
  npm run reset-link -- owner@example.com                a new sign-in link
  npm run add-company -- "Company" "Owner" owner@example.com`;

const [command = "start", ...rest] = process.argv.slice(2);
try {
  const config = readConfig(process.env);
  if (command === "start") await start(config);
  else if (command === "backup") backup(config);
  else if (command === "restore") restoreCopy(config, rest);
  else if (command === "reset-link") await resetLink(config, rest);
  else if (command === "add-company") await addCompany(config, rest);
  else console.log(HELP);
} catch (error) {
  if (error instanceof Refusal) console.error(error.message, error.fields, `\n${HELP}`);
  else console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
