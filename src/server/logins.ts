/*
 * Passwords, sessions and sign-in links. Modules cannot reach these tables,
 * because the storage they get only knows the tables of the schemas. Tokens
 * are stored as hashes, so a copy of the file lets nobody in.
 */
import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Who } from "../core/engine.ts";
import { refuse } from "../core/refusal.ts";
import { hashPassword, isPassword } from "./passwords.ts";

const HOUR = 3_600_000;
const IDLE_LIMIT = 12 * HOUR;
export const SESSION_LIMIT = 14 * 24 * HOUR;
const LINK_LIMIT = 3 * 24 * HOUR;
const NOTE_SEEN_EVERY = 60_000;

const TABLES = `
  CREATE TABLE IF NOT EXISTS server_logins (
    companyId TEXT NOT NULL, personId TEXT NOT NULL, hash TEXT NOT NULL,
    PRIMARY KEY (companyId, personId)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS server_sessions (
    token TEXT PRIMARY KEY, companyId TEXT NOT NULL, personId TEXT NOT NULL,
    startedAt INTEGER NOT NULL, seenAt INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS server_links (
    token TEXT PRIMARY KEY, companyId TEXT NOT NULL, personId TEXT NOT NULL,
    endsAt INTEGER NOT NULL,
    UNIQUE (companyId, personId)
  ) STRICT;`;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(24).toString("base64url");

/** Compared with when nobody has the email, so the answer takes as long either way. */
const NOBODY = await hashPassword(newToken());

export type Logins = ReturnType<typeof createLogins>;

export function createLogins(db: DatabaseSync, clock: () => Date) {
  db.exec(TABLES);
  const now = () => clock().getTime();
  const get = <T>(sql: string, ...values: (string | number)[]) =>
    db.prepare(sql).get(...values) as T | undefined;
  const all = <T>(sql: string, ...values: (string | number)[]) =>
    db.prepare(sql).all(...values) as T[];
  const run = (sql: string, ...values: (string | number)[]) => db.prepare(sql).run(...values);

  const peopleWith = (email: string) =>
    all<Who>(
      `SELECT companyId, id AS personId FROM base_people
       WHERE lower(email) = lower(?) AND active = 1`,
      email,
    );
  const hashOf = ({ companyId, personId }: Who) =>
    get<{ hash: string }>(
      "SELECT hash FROM server_logins WHERE companyId = ? AND personId = ?",
      companyId,
      personId,
    )?.hash;

  /** One email can belong to people in several companies. The password says which one is meant. */
  async function personFor(email: string, password: string): Promise<Who | null> {
    const candidates = peopleWith(email);
    let found: Who | null = null;
    for (const who of candidates) {
      const hash = hashOf(who);
      if (hash && (await isPassword(password, hash))) found ??= who;
    }
    if (candidates.length === 0) await isPassword(password, NOBODY);
    return found;
  }

  function endSessions({ companyId, personId }: Who): void {
    run("DELETE FROM server_sessions WHERE companyId = ? AND personId = ?", companyId, personId);
  }

  /** Otherwise an old session or link would work again on the day the access comes back. */
  function endWithoutAccess(): void {
    for (const table of ["server_sessions", "server_links"]) {
      run(`DELETE FROM ${table} WHERE (companyId, personId) IN
           (SELECT companyId, id FROM base_people WHERE active = 0)`);
    }
  }
  // Version 0.1.0 left them.
  endWithoutAccess();

  const link = (token: string) =>
    get<Who>(
      "SELECT companyId, personId FROM server_links WHERE token = ? AND endsAt > ?",
      hashToken(token),
      now(),
    );

  /** Refuses a password that already opens another company with the same email. */
  async function prepare(who: Who, email: string, password: string): Promise<string> {
    const other = await personFor(email, password);
    if (other && other.companyId !== who.companyId) {
      refuse("invalid", "Some fields need another look.", {
        password: "You already use this password for another company here. Choose a different one.",
      });
    }
    return hashPassword(password);
  }

  return {
    endWithoutAccess,
    peopleWith,
    personFor,
    prepare,

    async isPasswordOf(who: Who, password: string): Promise<boolean> {
      const hash = hashOf(who);
      return hash !== undefined && (await isPassword(password, hash));
    },

    /** Ends every session of the person, so whoever knew the old password is out. */
    savePassword(who: Who, hash: string): void {
      run(
        `INSERT INTO server_logins (companyId, personId, hash) VALUES (?, ?, ?)
         ON CONFLICT DO UPDATE SET hash = excluded.hash`,
        who.companyId,
        who.personId,
        hash,
      );
      endSessions(who);
    },

    startSession({ companyId, personId }: Who): string {
      const token = newToken();
      const oldest = now() - SESSION_LIMIT;
      run("DELETE FROM server_sessions WHERE startedAt < ?", oldest);
      const sql = "INSERT INTO server_sessions VALUES (?, ?, ?, ?, ?)";
      run(sql, hashToken(token), companyId, personId, now(), now());
      return token;
    },

    /** "isUse" is false for what a page reads by itself, so an open page keeps nobody signed in. */
    findSession(token: string, isUse = true): Who | null {
      const hash = hashToken(token);
      const session = get<Who & { seenAt: number }>(
        `SELECT companyId, personId, seenAt FROM server_sessions
         WHERE token = ? AND startedAt > ? AND seenAt > ?`,
        hash,
        now() - SESSION_LIMIT,
        now() - IDLE_LIMIT,
      );
      if (!session) return null;
      if (isUse && now() - session.seenAt > NOTE_SEEN_EVERY) {
        run("UPDATE server_sessions SET seenAt = ? WHERE token = ?", now(), hash);
      }
      return { companyId: session.companyId, personId: session.personId };
    },

    endSession(token: string): void {
      run("DELETE FROM server_sessions WHERE token = ?", hashToken(token));
    },

    /** Makes a link that works once. An earlier one for the same person stops working. */
    makeLink({ companyId, personId }: Who): string {
      const token = newToken();
      const sql = "INSERT OR REPLACE INTO server_links VALUES (?, ?, ?, ?)";
      run(sql, hashToken(token), companyId, personId, now() + LINK_LIMIT);
      return token;
    },

    findLink: (token: string): Who | null => link(token) ?? null,

    /** False when it was already used. */
    spendLink: (token: string): boolean =>
      run("DELETE FROM server_links WHERE token = ?", hashToken(token)).changes === 1,
  };
}
