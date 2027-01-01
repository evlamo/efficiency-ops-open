/* The data file, and copies of it. */
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, statfsSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AnyModule } from "../core/contract.ts";
import type { Storage } from "../core/storage.ts";
import { isDiskFull } from "./disk.ts";
import { createSqliteStorage, openDatabase } from "./sqlite.ts";

const FILE = "company.db";

const LOCKED = 5;

/** A new name in the backups folder. */
function backupPath(folder: string, ending = ""): string {
  const backups = join(folder, "backups");
  mkdirSync(backups, { recursive: true, mode: 0o700 });
  const time = new Date().toISOString().replaceAll(":", "-").replace("Z", "");
  return join(backups, `${time}${ending}.db`);
}

/** A complete copy, also while the server is running. Returns its path. */
export function backUp(db: DatabaseSync, folder: string): string {
  let file: string | undefined;
  try {
    file = backupPath(folder);
    db.prepare("VACUUM INTO ?").run(file);
    chmodSync(file, 0o600);
    return file;
  } catch (error) {
    // Half a copy looks like a backup to whoever needs one.
    if (file) for (const part of ["", "-journal"]) rmSync(file + part, { force: true });
    backupFailed(error, file ? dirname(file) : folder);
  }
}

/** SQLite may only report that it could not open a file when even its creation fails. */
export function backupFailed(error: unknown, folder: string): never {
  let full = isDiskFull(error);
  if (!full) {
    try {
      full = statfsSync(folder).bavail === 0;
    } catch {
      // The folder itself may be inaccessible.
    }
  }
  if (full)
    throw new Error("The disk is full, so no copy was made. Make room on it, then try again.");
  const reason = error instanceof Error ? error.message : String(error);
  throw new Error(
    `No copy was made. The disk may be full. Check the space and folder permissions. ${reason}`,
  );
}

export const hasData = (folder: string) => existsSync(join(folder, FILE));

/** Writes a checked copy without its sessions and links, which may have been ended since. */
function copyChecked(copy: string, to: string): void {
  rmSync(to, { force: true });
  try {
    const source = new DatabaseSync(copy, { readOnly: true });
    try {
      const { integrity_check: state } = source.prepare("PRAGMA integrity_check").get() ?? {};
      if (state !== "ok") throw new Error("it is damaged");
      source.prepare("SELECT id FROM base_company").all();
      source.prepare("VACUUM INTO ?").run(to);
    } finally {
      source.close();
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : error;
    throw new Error(`${copy} is not a usable backup: ${reason}. Nothing was changed.`);
  }
  chmodSync(to, 0o600);
  const db = new DatabaseSync(to);
  db.exec("DROP TABLE IF EXISTS server_sessions; DROP TABLE IF EXISTS server_links;");
  db.close();
}

/** Only possible when nothing else has the file open. A damaged file does not stop a restore. */
function assertNotInUse(file: string): void {
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode = DELETE");
  } catch (error) {
    if ((error as { errcode?: number }).errcode !== LOCKED) return;
    throw new Error("The server is running. Stop it first, then restore. Nothing was changed.");
  } finally {
    db.close();
  }
}

/** Puts a backup in place. Returns where the data it replaced is kept, or null if there was none. */
export function restore(folder: string, copy: string): string | null {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, FILE);
  const next = `${file}.new`;
  try {
    copyChecked(copy, next);
    let kept: string | null = null;
    if (existsSync(file)) {
      assertNotInUse(file);
      kept = backupPath(folder, "-replaced");
      for (const part of ["", "-wal", "-shm"]) {
        if (existsSync(file + part)) renameSync(file + part, kept + part);
      }
    }
    renameSync(next, file);
    return kept;
  } finally {
    // After a refusal no second copy of the data stays behind.
    rmSync(next, { force: true });
  }
}

/** The file as it is, without bringing it up to date. */
export function openFile(folder: string): DatabaseSync {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, FILE);
  const db = openDatabase(file);
  chmodSync(file, 0o600);
  return db;
}

export function openData(
  folder: string,
  modules: readonly AnyModule[],
): { db: DatabaseSync; storage: Storage } {
  const db = openFile(folder);
  const storage = createSqliteStorage(db, modules, () => {
    console.log(`This version adds fields. The old data is kept in ${backUp(db, folder)}`);
  });
  return { db, storage };
}
