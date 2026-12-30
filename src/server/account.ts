/* What happens at /api/account: setting up, signing in and out, passwords and sign-in links. */
import { randomInt, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  type AccountState,
  type Brand,
  changePasswordInput,
  type Invitation,
  joinInput,
  setupInput,
  signInInput,
} from "../core/account.ts";
import { type Engine, randomId, type Who } from "../core/engine.ts";
import { check, type Infer, id, text } from "../core/fields.ts";
import { refuse } from "../core/refusal.ts";
import type { Storage } from "../core/storage.ts";
import { type Limiter, networkOf } from "./limiter.ts";
import type { Logins } from "./logins.ts";

const FREE_PER_ACCOUNT = 4;
const FREE_PER_NETWORK = 30;

export interface AccountOptions {
  engine: Engine;
  storage: Storage;
  db: DatabaseSync;
  logins: Logins;
  limiter: Limiter;
  /** From data/brand.json, for the first company. */
  brandFile: Partial<Brand>;
}

/** Who is asking, and from where. */
export interface Caller {
  who: Who | null;
  token: string | null;
  address: string;
}

export interface AccountAnswer {
  result: unknown;
  /** A new session for the cookie, or null to end the current one. */
  session?: string | null;
}

/** Eight letters and digits in two groups, without ones that look alike. */
export function newSetupCode(): string {
  const letters = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const code = Array.from({ length: 8 }, () => letters[randomInt(letters.length)]).join("");
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

const plain = (code: string) => Buffer.from(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));

function isSameCode(given: string, right: string): boolean {
  const [a, b] = [plain(given), plain(right)];
  return a.length === b.length && timingSafeEqual(a, b);
}

const LINK_ENDED = "This link has expired or was already used. Ask an owner for a new one.";

export function createAccount(options: AccountOptions) {
  const { engine, storage, db, logins, limiter, brandFile } = options;
  const setupCode = newSetupCode();

  const assertNotSetUp = () => {
    if (companyIds().length > 0) refuse("conflict", "This is already set up. Sign in instead.");
  };
  const companyIds = () => {
    const rows = db.prepare("SELECT companyId FROM base_company").all();
    return rows.map(({ companyId }) => String(companyId));
  };
  const needsSetup = () => companyIds().length === 0;

  function brandOf(companyId: string): Brand | null {
    const company = storage.find(companyId, "base_company", "company");
    if (!company) return null;
    const { name, color, logo, logoDark, tabTitle, icon } = company as unknown as Brand;
    return { name, color, logo, logoDark, tabTitle, icon };
  }

  /** The brand of whoever is signed in, or of the only company there is. */
  function brandFor(who: Who | null): Brand | null {
    if (who) return brandOf(who.companyId);
    const [first, second] = companyIds();
    if (first && !second) return brandOf(first);
    const { name = "", color = "", logo = "", logoDark = "", tabTitle = "", icon = "" } = brandFile;
    return first || !name ? null : { name, color, logo, logoDark, tabTitle, icon };
  }

  function signedIn(who: Who): AccountAnswer {
    return { result: { personId: who.personId }, session: logins.startSession(who) };
  }

  /**
   * Being told that a password is used for another company is as good as a
   * guess at it. So these tries are counted per email, and never forgotten early.
   */
  function hashFor(who: Who, email: string, password: string): Promise<string> {
    const isShared = logins.peopleWith(email).some(({ companyId }) => companyId !== who.companyId);
    if (isShared) limiter.take(`shared ${email.toLowerCase()}`, FREE_PER_ACCOUNT);
    return logins.prepare(who, email, password);
  }

  function personOf({ who }: Caller): Who {
    return who ?? refuse("signedOut", "Please sign in again.");
  }

  function invited(token: string) {
    const who = logins.findLink(token);
    const person = who && storage.find(who.companyId, "base_people", who.personId);
    if (!who || !person?.active) return refuse("missing", LINK_ENDED);
    return { who, name: String(person.name), email: String(person.email) };
  }

  const operations: Record<
    string,
    (input: unknown, caller: Caller) => AccountAnswer | Promise<AccountAnswer>
  > = {
    state(_input, { who }) {
      const brand = brandFor(who);
      const state: AccountState = {
        needsSetup: needsSetup(),
        personId: who?.personId ?? null,
        brand,
      };
      return { result: state };
    },

    async setUp(input, { address }) {
      const { code, company, name, email, password, timeZone } = check(
        { ...setupInput, timeZone: text("Time zone") },
        input,
      );
      assertNotSetUp();
      const key = `setup ${networkOf(address)}`;
      limiter.take(key, FREE_PER_ACCOUNT);
      if (!isSameCode(code, setupCode)) {
        refuse("invalid", "Some fields need another look.", {
          code: "This code is not right. Check the window where the server was started.",
        });
      }
      limiter.forget(key);
      const hash = await hashFor({ companyId: "", personId: "" }, email, password);
      // Someone else can have finished while the password was hashed.
      assertNotSetUp();
      const who = engine.createCompany(randomId(), {
        company: { ...brandFile, name: company, timeZone },
        owner: { name, email },
        modules: [],
      });
      logins.savePassword(who, hash);
      return signedIn(who);
    },

    async signIn(input, { address }) {
      const { email, password } = check(signInInput, input);
      const network = networkOf(address);
      const account = `${email.toLowerCase()} ${network}`;
      limiter.take(network, FREE_PER_NETWORK);
      limiter.take(account, FREE_PER_ACCOUNT);
      const who = await logins.personFor(email, password);
      if (!who) return refuse("invalid", "This email and password do not match.");
      limiter.forget(account);
      limiter.giveBack(network);
      return signedIn(who);
    },

    signOut(_input, { token }) {
      if (token) logins.endSession(token);
      return { result: null, session: null };
    },

    async changePassword(input, caller) {
      const who = personOf(caller);
      const { current, next } = check(changePasswordInput, input);
      const key = `change ${who.companyId} ${who.personId}`;
      limiter.take(key, FREE_PER_ACCOUNT);
      if (!(await logins.isPasswordOf(who, current))) {
        const fields = { current: "This is not your current password." };
        refuse("invalid", "Some fields need another look.", fields);
      }
      limiter.forget(key);
      const person = storage.find(who.companyId, "base_people", who.personId);
      logins.savePassword(who, await hashFor(who, String(person?.email), next));
      return signedIn(who);
    },

    /** The engine decides whether this person may do it, and writes the history. */
    makeLink(input, caller) {
      const who = personOf(caller);
      const { id: personId } = check({ id: id("Person") }, input);
      engine.run(who, "base", "noteSignInLink", { id: personId });
      return { result: logins.makeLink({ companyId: who.companyId, personId }) };
    },

    openLink(input) {
      const { token } = check({ token: id("Link") }, input);
      const { who, name, email } = invited(token);
      const invitation = { name, email, brand: brandOf(who.companyId) } as Invitation;
      return { result: invitation };
    },

    async join(input) {
      const shape = { ...joinInput, token: id("Link") };
      const { token, password }: Infer<typeof shape> = check(shape, input);
      const { who, email } = invited(token);
      const hash = await hashFor(who, email, password);
      if (!logins.spendLink(token)) refuse("missing", LINK_ENDED);
      logins.savePassword(who, hash);
      return signedIn(who);
    },
  };

  for (const companyId of companyIds()) engine.addNewModules(companyId);

  return {
    needsSetup,
    setupCode,
    brandFor,
    async run(name: string, input: unknown, caller: Caller): Promise<AccountAnswer> {
      const operation = Object.hasOwn(operations, name) ? operations[name] : undefined;
      return operation ? operation(input, caller) : refuse("missing", "There is no such action.");
    },
  };
}

export type Account = ReturnType<typeof createAccount>;
