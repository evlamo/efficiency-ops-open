/* The real server over real HTTP, each test with its own data folder. */
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type TestContext, test } from "node:test";
import { createEngine, type Engine } from "../src/core/engine.ts";
import { buildSample } from "../src/core/sample.ts";
import type { Account } from "../src/server/account.ts";
import type { Config } from "../src/server/config.ts";
import { readConfig } from "../src/server/config.ts";
import { backUp, openData } from "../src/server/data.ts";
import type { AppFile } from "../src/server/files.ts";
import { createHandler } from "../src/server/http.ts";
import { networkOf } from "../src/server/limiter.ts";
import { createLogins, type Logins } from "../src/server/logins.ts";
import { startServer } from "../src/server/server.ts";
import { exampleInput, namesRecord, operations } from "./operations.ts";
import { allModules } from "./support.ts";

const HOUR = 3_600_000;
const PASSWORD = "quiet harbor lamp";
const OWNER = { email: "olive@example.com", password: PASSWORD };

const PAGE = '<head><title>Loading</title><link rel="icon" href="data:," /></head>';
const files = new Map<string, AppFile>([
  ["/index.html", { body: Buffer.from(PAGE), type: "text/html" }],
  ["/assets/a.js", { body: Buffer.from("1"), type: "text/javascript" }],
]);

interface Answer {
  status: number;
  // Each test knows which operation it asked for.
  // biome-ignore lint/suspicious/noExplicitAny: the shape depends on the operation
  body: any;
  cookie: string;
}

/** One browser: keeps its cookie, like a person would. */
function browserAt(url: string, headers: Record<string, string> = {}) {
  let cookie = "";
  return async (path: string, input: unknown = {}, receiptKey?: string): Promise<Answer> => {
    const response = await fetch(`${url}/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, ...headers },
      body: JSON.stringify({ input, receiptKey, shownCurrency: "USD" }),
    });
    const set = response.headers.get("set-cookie") ?? "";
    if (set) cookie = set.split(";")[0] ?? "";
    return { status: response.status, body: await response.json(), cookie: set };
  };
}

function dataFolder(t: TestContext): string {
  const folder = mkdtempSync(join(tmpdir(), "server-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

async function running(t: TestContext, change: Partial<Config> = {}) {
  let now = Date.now();
  const folder = change.dataFolder ?? dataFolder(t);
  const config = { ...readConfig({ PORT: "0" }), ...change, dataFolder: folder };
  const { url, account, close } = await startServer(config, { clock: () => new Date(now), files });
  t.after(close);
  const wait = (ms: number) => {
    now += ms;
  };
  const browser = (headers?: Record<string, string>) => browserAt(url, headers);
  return { url, account, folder, wait, browser, close };
}

/** The answers of the server when the engine does what the test wants. */
async function serve(engine: Pick<Engine, "run">) {
  const server = createServer(
    createHandler({
      engine: engine as Engine,
      account: {} as Account,
      logins: {
        findSession: () => ({ companyId: "acme", personId: "olive" }),
      } as unknown as Logins,
      files,
      config: readConfig({}),
    }),
  );
  await once(server.listen(0, "127.0.0.1"), "listening");
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => void server.close() };
}

/** A server with a company, its owner signed in, and every module on. */
async function withCompany(t: TestContext, change: Partial<Config> = {}) {
  const server = await running(t, change);
  const owner = server.browser();
  const details = { company: "Acme", name: "Olive", timeZone: "America/Chicago", ...OWNER };
  const setUp = await owner("account/setUp", { ...details, code: server.account.setupCode });
  assert.equal(setUp.status, 200);
  for (const { schema } of allModules) {
    if (schema.id !== "base") await owner("base/setModule", { id: schema.id, on: true });
  }
  /** Adds a person and signs them in through their link. */
  async function hire(role: string, email: string) {
    const { body: person } = await owner("base/addPerson", { name: role, email, role });
    const { body: token } = await owner("account/makeLink", { id: person.id });
    const browser = server.browser();
    assert.equal((await browser("account/join", { token, password: PASSWORD })).status, 200);
    return { browser, id: person.id as string, token: token as string };
  }
  return { ...server, owner, hire, setUp };
}

test("setting up needs the code from the server window, and works once", async (t) => {
  const { browser, account } = await running(t);
  const visitor = browser();
  const details = { company: "Acme", name: "Olive", timeZone: "America/Chicago", ...OWNER };
  assert.equal((await visitor("account/state")).body.needsSetup, true);
  const wrong = await visitor("account/setUp", { ...details, code: "AAAA-AAAA" });
  assert.deepEqual(
    [wrong.status, wrong.body.fields.code],
    [400, "This code is not right. Check the window where the server was started."],
  );

  const code = account.setupCode.toLowerCase().replace("-", " ");
  assert.equal((await visitor("account/setUp", { ...details, code })).status, 200);
  assert.equal((await visitor("base/start")).body.company.name, "Acme");
  const again = await browser()("account/setUp", { ...details, code });
  assert.equal(again.status, 409);
});

test("every module starts switched off, and its address then does not exist", async (t) => {
  const { browser, account } = await running(t);
  const owner = browser();
  const details = { company: "Acme", name: "Olive", timeZone: "America/Chicago", ...OWNER };
  await owner("account/setUp", { ...details, code: account.setupCode });
  assert.equal((await owner("pipeline/board")).status, 404);
  await owner("base/setModule", { id: "pipeline", on: true });
  assert.equal((await owner("pipeline/board")).status, 200);
});

test("the cookie cannot be read by scripts, and is only sent over HTTPS when there is HTTPS", async (t) => {
  const plain = await withCompany(t);
  assert.match(plain.setUp.cookie, /^session=.+; HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(plain.setUp.cookie, /Secure/);
  const secure = await withCompany(t, { publicUrl: "https://ops.example.com" });
  assert.match(secure.setUp.cookie, /^__Host-session=.+; HttpOnly; .*; Secure$/);
});

test("signing in fails the same way for a wrong password and an unknown email", async (t) => {
  const { browser } = await withCompany(t);
  const wrong = await browser()("account/signIn", { ...OWNER, password: "not this one" });
  const unknown = await browser()("account/signIn", { ...OWNER, email: "nobody@example.com" });
  assert.deepEqual(wrong.body, unknown.body);
  const right = await browser()("account/signIn", { ...OWNER, email: "OLIVE@example.com" });
  assert.equal(right.status, 200);
});

test("guessing gets slower, also when many tries arrive at once, and stops slowing later", async (t) => {
  const { browser, wait } = await withCompany(t);
  const guess = () => browser()("account/signIn", { ...OWNER, password: "not this one" });
  const statuses = (await Promise.all(Array.from({ length: 12 }, guess))).map((a) => a.status);
  assert.equal(statuses.filter((status) => status === 400).length, 5);
  assert.equal(statuses.filter((status) => status === 429).length, 7);
  const right = () => browser()("account/signIn", OWNER);
  assert.equal((await right()).status, 429);
  wait(2 * HOUR);
  assert.equal((await right()).status, 200);
});

test("a page that reads by itself does not keep anyone signed in", async (t) => {
  const { owner, browser, wait } = await withCompany(t);
  const { cookie } = await owner("account/signIn", OWNER);
  const byItself = browser({ cookie: cookie.split(";")[0] ?? "", "x-background": "1" });
  for (let hour = 0; hour < 11; hour += 1) {
    wait(HOUR);
    assert.equal((await byItself("base/start")).status, 200);
    assert.notEqual((await byItself("account/state")).body.personId, null);
  }
  // What a person does in between counts as before.
  assert.equal((await owner("base/start")).status, 200);
  for (let hour = 0; hour < 11; hour += 1) {
    wait(HOUR);
    assert.equal((await byItself("base/start")).status, 200);
  }
  wait(1.1 * HOUR);
  assert.equal((await byItself("base/start")).status, 401);
  assert.equal((await byItself("account/state")).body.personId, null);
  assert.equal((await owner("base/start")).status, 401);
});

test("a session ends after 12 quiet hours, after 14 days, and on signing out", async (t) => {
  const { owner, wait } = await withCompany(t);
  wait(11 * HOUR);
  assert.equal((await owner("base/start")).status, 200);
  wait(13 * HOUR);
  assert.equal((await owner("base/start")).status, 401);

  await owner("account/signIn", OWNER);
  for (let day = 0; day < 27; day += 1) {
    wait(11 * HOUR);
    await owner("base/start");
  }
  wait(40 * HOUR);
  assert.equal((await owner("base/start")).status, 401);

  await owner("account/signIn", OWNER);
  const { cookie } = await owner("account/signOut");
  assert.match(cookie, /Max-Age=0/);
  assert.equal((await owner("base/start")).status, 401);
});

test("a sign-in link works once, for three days, and only the newest one", async (t) => {
  const { owner, hire, browser, wait } = await withCompany(t);
  const { id, token } = await hire("field", "finn@example.com");
  const join = (link: string) => browser()("account/join", { token: link, password: PASSWORD });
  assert.equal((await join(token)).status, 404);

  const older = (await owner("account/makeLink", { id })).body;
  const newer = (await owner("account/makeLink", { id })).body;
  assert.equal((await join(older)).status, 404);
  assert.equal(
    (await browser()("account/openLink", { token: newer })).body.email,
    "finn@example.com",
  );
  wait(73 * HOUR);
  assert.equal((await join(newer)).status, 404);
});

test("only an owner can make a sign-in link, and the history shows it", async (t) => {
  const { owner, hire } = await withCompany(t);
  const manager = await hire("manager", "mina@example.com");
  const { id } = await hire("field", "finn@example.com");
  assert.equal((await manager.browser("account/makeLink", { id })).status, 403);
  const { body } = await owner("base/history", {});
  assert.match(JSON.stringify(body), /Made a sign-in link for field/);
});

test("roles are enforced by the server, not only hidden on screen", async (t) => {
  const { hire } = await withCompany(t);
  const { browser: field } = await hire("field", "finn@example.com");
  assert.equal((await field("base/people")).status, 403);
  assert.equal((await field("base/setModule", { id: "pipeline", on: false })).status, 403);
  assert.equal((await field("invoices/invoices")).status, 403);
});

test("every action and every question turns away the roles that may not use it", async (t) => {
  const { hire } = await withCompany(t);
  let refused = 0;
  for (const role of ["manager", "field"]) {
    const { browser } = await hire(role, `${role}@example.com`);
    for (const { moduleId, name, permission, seePermission, input } of operations) {
      if (permission.roles.includes(role) && seePermission.roles.includes(role)) continue;
      const { status } = await browser(`${moduleId}/${name}`, exampleInput(input, "none"));
      assert.equal(status, 403, `${moduleId}/${name} as ${role}`);
      refused += 1;
    }
  }
  assert.ok(refused > 20);
});

test("someone who loses access is out at once", async (t) => {
  const { owner, hire } = await withCompany(t);
  const { browser, id } = await hire("field", "finn@example.com");
  const person = { id, name: "Finn", email: "finn@example.com", role: "field", version: 1 };
  assert.equal((await browser("base/start")).status, 200);
  await owner("base/editPerson", { ...person, active: false });
  assert.equal((await browser("base/start")).status, 401);
  const signIn = await browser("account/signIn", { email: person.email, password: PASSWORD });
  assert.equal(signIn.status, 400);
});

test("access that comes back needs the password again, and an open link stays dead", async (t) => {
  const { owner, hire } = await withCompany(t);
  const { browser, id } = await hire("field", "finn@example.com");
  const person = { id, name: "Finn", email: "finn@example.com", role: "field" };
  const { body: token } = await owner("account/makeLink", { id });
  const office = await hire("manager", "mina@example.com");
  await owner("base/editPerson", { ...person, version: 1, active: false });
  await owner("base/editPerson", { ...person, version: 2, active: true });
  assert.equal((await browser("base/start")).status, 401);
  assert.equal((await browser("account/openLink", { token })).status, 404);
  const signIn = await browser("account/signIn", { email: person.email, password: PASSWORD });
  assert.equal(signIn.status, 200);

  // Only turning access off or on does it, and only for this person.
  await owner("base/editPerson", { ...person, name: "Finn Field", version: 3, active: true });
  assert.equal((await browser("base/start")).status, 200);
  assert.equal((await office.browser("base/start")).status, 200);
});

test("a new password signs the person out everywhere else", async (t) => {
  const { owner, browser } = await withCompany(t);
  const phone = browser();
  await phone("account/signIn", OWNER);
  const change = (current: string, next: string) =>
    owner("account/changePassword", { current, next });
  assert.equal((await change("not this one", "a longer new one")).status, 400);
  assert.equal((await change(PASSWORD, "short")).status, 400);
  assert.equal((await change(PASSWORD, "a longer new one")).status, 200);
  assert.equal((await owner("base/start")).status, 200);
  assert.equal((await phone("base/start")).status, 401);
});

test("nobody gets anything without signing in", async (t) => {
  const { browser } = await withCompany(t);
  for (const { schema, queries, actions } of allModules) {
    for (const name of [...Object.keys(queries), ...Object.keys(actions)]) {
      assert.equal((await browser()(`${schema.id}/${name}`)).status, 401, `${schema.id}/${name}`);
    }
  }
});

test("two companies on one server never see each other", async (t) => {
  const folder = dataFolder(t);
  const { db, storage } = openData(folder, allModules);
  const engine = createEngine({ modules: allModules, storage });
  const other = engine.createCompany("other", {
    company: { name: "Other" },
    owner: { name: "Otto", email: "otto@example.com" },
    modules: allModules.map(({ schema }) => schema.id as string),
  });
  const secret = engine.run(other, "base", "addCustomer", { name: "Secret" }) as { id: string };
  engine.createCompany("mine", {
    company: { name: "Mine" },
    owner: { name: "Olive", email: OWNER.email },
    modules: allModules.map(({ schema }) => schema.id as string),
  });
  const logins = createLogins(db, () => new Date());
  const [olive] = logins.peopleWith(OWNER.email);
  assert.ok(olive);
  const token = logins.makeLink(olive);
  db.close();

  const { browser } = await running(t, { dataFolder: folder });
  const mine = browser();
  assert.equal((await mine("account/state")).body.brand, null);
  await mine("account/join", { token, password: PASSWORD });
  assert.equal((await mine("account/state")).body.brand.name, "Mine");
  assert.deepEqual((await mine("base/customers")).body, []);
  assert.equal((await mine("base/customer", { id: secret.id })).status, 404);
  assert.equal((await mine("account/makeLink", { id: other.personId })).status, 404);
});

test("nothing of another company can be read or changed, whichever id is sent", async (t) => {
  const { folder, owner, hire } = await withCompany(t);
  const { db, storage } = openData(folder, allModules);
  t.after(() => db.close());
  buildSample({
    modules: allModules,
    storage,
    now: new Date("2026-03-11T15:00:00Z"),
    timeZone: "America/New_York",
  });
  const tables = allModules.flatMap(({ schema }) =>
    Object.keys(schema.tables).map((table) => `${schema.id}_${table}`),
  );
  const theirs = () => JSON.stringify(tables.map((table) => storage.list("sample", table)));
  const before = theirs();
  // Settings and switches have the same ids in every company, so those are left out.
  const ids = tables
    .filter((table) => !["base_company", "base_modules"].includes(table))
    .flatMap((table) => storage.list("sample", table).slice(0, 2))
    .map(({ id }) => id);
  assert.ok(ids.length > 10);
  await hire("field", "finn@example.com");
  for (const { moduleId, name, input } of operations) {
    if (!namesRecord(input)) continue;
    for (const id of ids) {
      const { body } = await owner(`${moduleId}/${name}`, exampleInput(input, id));
      assert.doesNotMatch(JSON.stringify(body), /Marlpit|Rosa|Willow/, `${moduleId}/${name}`);
    }
  }
  assert.equal(theirs(), before);
});

test("the hint about a password used elsewhere cannot be used to guess it", async (t) => {
  const { folder, browser } = await withCompany(t);
  const { db, storage } = openData(folder, allModules);
  t.after(() => db.close());
  const spy = createEngine({ modules: allModules, storage }).createCompany("spy", {
    company: { name: "Spy" },
    owner: { name: "Sly", email: OWNER.email },
    modules: [],
  });
  const logins = createLogins(db, () => new Date());
  const statuses: number[] = [];
  for (const guess of ["wrong guess one", PASSWORD, "wrong guess two", "wrong guess three"]) {
    const input = { token: logins.makeLink(spy), password: guess };
    statuses.push((await browser()("account/join", input)).status);
  }
  assert.deepEqual(statuses, [200, 400, 200, 200]);
  const more = { token: logins.makeLink(spy), password: "wrong guess four" };
  await browser()("account/join", more);
  const next = { token: logins.makeLink(spy), password: PASSWORD };
  assert.equal((await browser()("account/join", next)).status, 429);
});

test("other websites, other kinds of requests and odd ones are refused", async (t) => {
  const { url, browser } = await withCompany(t);
  const foreign = await browser({ origin: "https://evil.example" })("account/signIn", OWNER);
  assert.equal(foreign.status, 403);
  assert.equal((await browser({ "content-type": "text/plain" })("account/state")).status, 400);
  assert.equal((await fetch(`${url}/api/account/state`)).status, 404);
  assert.equal((await browser()("account/state", "x".repeat(20_000))).status, 400);
  for (const name of ["constructor", "__proto__", "toString"]) {
    assert.equal((await browser()(`account/${name}`)).status, 404);
  }
  for (const path of ["/data/company.db", "/..%2f..%2fpackage.json", "/assets/", "/package.json"]) {
    assert.equal((await fetch(`${url}${path}`)).status, 404);
  }
});

test("every answer carries the headers that protect the page", async (t) => {
  const { url } = await running(t);
  const secure = await running(t, { publicUrl: "https://ops.example.com" });
  for (const path of ["/", "/assets/a.js", "/nothing", "/api/base/start"]) {
    const { headers } = await fetch(url + path);
    const policy = headers.get("content-security-policy") ?? "";
    assert.match(policy, /default-src 'none'; script-src 'self';/, path);
    assert.match(policy, /frame-ancestors 'none'/, path);
    assert.equal(headers.get("x-content-type-options"), "nosniff", path);
    assert.equal(headers.get("referrer-policy"), "no-referrer", path);
    assert.equal(headers.get("cross-origin-opener-policy"), "same-origin", path);
    assert.equal(headers.get("strict-transport-security"), null, path);
  }
  assert.match(
    (await fetch(secure.url)).headers.get("strict-transport-security") ?? "",
    /max-age=/,
  );
});

/** Wrong passwords for many people, each try with its own headers. Returns the last status. */
async function guess(server: Awaited<ReturnType<typeof running>>, from: (index: number) => string) {
  let status = 0;
  for (let index = 0; index < 32; index += 1) {
    const visitor = server.browser({ "x-forwarded-for": from(index) });
    const input = { email: `person${index}@example.com`, password: PASSWORD };
    status = (await visitor("account/signIn", input)).status;
  }
  return status;
}

// Both tests make the real server do a full password check even for each unknown name.
// Keep the checks sequential and at production strength, including on a busy machine.
const proxyTime = { timeout: 60_000 };

test(
  "behind a proxy only the address that the proxy saw counts, not what the visitor made up",
  proxyTime,
  async (t) => {
    const behind = await withCompany(t, { trustProxy: true });
    assert.equal(await guess(behind, (index) => `10.0.0.${index}, 203.0.113.9`), 429);
    const elsewhere = behind.browser({ "x-forwarded-for": "203.0.113.9, 198.51.100.7" });
    assert.equal((await elsewhere("account/signIn", OWNER)).status, 200);
  },
);

test("without TRUST_PROXY nobody can name their own address", proxyTime, async (t) => {
  assert.equal(readConfig({}).trustProxy, false);
  assert.equal(readConfig({ TRUST_PROXY: "1" }).trustProxy, true);
  const open = await withCompany(t);
  assert.equal(await guess(open, (index) => `203.0.113.${index}`), 429);
});

test("a company name with code in it stays text in the browser tab", async (t) => {
  const { owner, url } = await withCompany(t);
  const { body } = await owner("base/start");
  const name = '</title><script>alert("x")</script>&amp;';
  const saved = await owner("base/saveCompany", { ...body.company, name });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const page = await (await fetch(url)).text();
  assert.doesNotMatch(page, /<script/);
  const shown = "&lt;/title>&lt;script>alert(&quot;x&quot;)&lt;/script>&amp;amp;";
  assert.ok(page.includes(`<title>${shown}</title>`), page);
});

test("the data file itself refuses to change or remove a line of the history", async (t) => {
  const { folder } = await withCompany(t);
  const { db } = openData(folder, allModules);
  t.after(() => db.close());
  const count = () => db.prepare("SELECT count(*) AS lines FROM base_history").get()?.lines;
  const before = count();
  assert.ok(Number(before) > 0);
  assert.throws(() => db.exec("UPDATE base_history SET text = 'x'"), /History cannot be changed/);
  assert.throws(() => db.exec("DELETE FROM base_history"), /History cannot be deleted/);
  assert.equal(count(), before);
});

test("the same request sent twice is done once", async (t) => {
  const { owner } = await withCompany(t);
  const add = () => owner("base/addCustomer", { name: "Once" }, "receipt-key-0001");
  const [first, second] = [await add(), await add()];
  assert.deepEqual(first.body, second.body);
  assert.equal((await owner("base/customers")).body.length, 1);
});

test("an error shows no details of the inside", async (t) => {
  const { owner, folder } = await withCompany(t);
  const db = new DatabaseSync(join(folder, "company.db"));
  db.exec("DROP TABLE base_customers");
  db.close();
  const errors = t.mock.method(console, "error", () => {});
  const { status, body } = await owner("base/customers");
  assert.deepEqual([status, body], [500, { message: "Something went wrong on the server." }]);
  assert.equal(errors.mock.callCount(), 1);
});

test("passwords and tokens are only stored as hashes", async (t) => {
  const { folder, setUp, hire, close } = await withCompany(t);
  const { token } = await hire("field", "finn@example.com");
  await close();
  const stored = readFileSync(join(folder, "company.db"), "latin1");
  const session = /session=([^;]+)/.exec(setUp.cookie)?.[1] ?? "";
  assert.ok(session.length > 20 && token.length > 20);
  for (const secret of [PASSWORD, session, token]) assert.ok(!stored.includes(secret));
  assert.match(stored, /scrypt-15-8-3\$/);
});

test("a copy made while running opens as a working company", async (t) => {
  const { owner, folder } = await withCompany(t);
  await owner("base/addCustomer", { name: "In the copy" });
  const { db } = openData(folder, allModules);
  const file = backUp(db, folder);
  db.close();
  await owner("base/addCustomer", { name: "Too late" });

  const restored = dataFolder(t);
  writeFileSync(join(restored, "company.db"), readFileSync(file));
  const { browser } = await running(t, { dataFolder: restored });
  const visitor = browser();
  assert.equal((await visitor("account/signIn", OWNER)).status, 200);
  const names = (await visitor("base/customers")).body.map(({ name }: { name: string }) => name);
  assert.deepEqual(names, ["In the copy"]);
});

/** What SQLite says when there is no room left. */
const noRoom = () => Object.assign(new Error("database or disk is full"), { errcode: 13 });

test("a backup that cannot open its file names a full disk as one possible cause", (t) => {
  const folder = dataFolder(t);
  const db = {
    prepare() {
      throw new Error("unable to open database file");
    },
  } as unknown as DatabaseSync;
  assert.throws(() => backUp(db, folder), /disk may be full.*unable to open database file/);
  assert.deepEqual(readdirSync(join(folder, "backups")), []);
});

test("a copy that does not fit leaves no file behind, and says that the disk is full", (t) => {
  const folder = dataFolder(t);
  const write = (file: string) => {
    writeFileSync(file, "");
    throw noRoom();
  };
  const db = { prepare: () => ({ run: write }) } as unknown as DatabaseSync;
  assert.throws(
    () => backUp(db, folder),
    /^Error: The disk is full, so no copy was made\. Make room/,
  );
  assert.deepEqual(readdirSync(join(folder, "backups")), []);
});

test("a save that does not fit says that the disk is full", async (t) => {
  t.mock.method(console, "error", () => {});
  const { url, close } = await serve({
    run: () => {
      throw noRoom();
    },
  });
  t.after(close);
  const { status, body } = await browserAt(url, { cookie: "session=any" })("base/addCustomer");
  assert.equal(status, 507);
  assert.match(body.message, /^The disk of the server is full, so nothing was saved\./);
  assert.equal(body.kind, "full");
});

test("a file from an older version gets new fields and modules, after a copy", async (t) => {
  const { owner, folder, close } = await withCompany(t);
  await owner("base/addCustomer", { name: "Old friend" });
  await close();
  const old = new DatabaseSync(join(folder, "company.db"));
  old.exec("ALTER TABLE base_customers DROP COLUMN notes");
  old.exec("DROP TABLE invoices_payments; DELETE FROM base_modules WHERE id = 'invoices'");
  old.close();

  t.mock.method(console, "log", () => {});
  const { browser } = await running(t, { dataFolder: folder });
  assert.equal(readdirSync(join(folder, "backups")).length, 1);
  const visitor = browser();
  await visitor("account/signIn", OWNER);
  assert.equal((await visitor("base/customers")).body[0].name, "Old friend");
  assert.equal((await visitor("invoices/invoices")).status, 404);
  assert.equal((await visitor("base/setModule", { id: "invoices", on: true })).status, 200);
  assert.equal((await visitor("invoices/invoices")).status, 200);
});

test("a field that changed its type stops the start and changes nothing", async (t) => {
  const { folder, close } = await withCompany(t);
  await close();
  const file = join(folder, "company.db");
  const old = new DatabaseSync(file);
  old.exec("ALTER TABLE base_costs DROP COLUMN yearlyCents");
  old.exec("ALTER TABLE base_costs ADD COLUMN yearlyCents TEXT");
  old.close();
  assert.throws(() => openData(folder, allModules), /base_costs\.yearlyCents changed/);
  assert.ok(!existsSync(join(folder, "backups")));
});

test("brand.json brands the setup page and the company made from it", async (t) => {
  const folder = dataFolder(t);
  const brand = { name: 'Bright & "Co"', color: "#0a7d55", tabTitle: "Bright" };
  writeFileSync(join(folder, "brand.json"), JSON.stringify(brand));
  const { url, browser, account } = await running(t, { dataFolder: folder });
  assert.match(await (await fetch(url)).text(), /<title>Bright<\/title>/);
  const visitor = browser();
  assert.equal((await visitor("account/state")).body.brand.color, "#0a7d55");
  const details = { company: "Bright LLC", name: "Olive", timeZone: "America/Chicago", ...OWNER };
  await visitor("account/setUp", { ...details, code: account.setupCode });
  const { company } = (await visitor("base/start")).body;
  assert.deepEqual([company.name, company.color], ["Bright LLC", "#0a7d55"]);

  writeFileSync(join(folder, "brand.json"), JSON.stringify({ colour: "#000000" }));
  const config = { ...readConfig({ PORT: "0" }), dataFolder: folder };
  await assert.rejects(startServer(config, { files }), /"colour" is not one of/);
});

test("a connection that never sends anything cannot keep the server from stopping", async (t) => {
  const { url, close } = await running(t);
  const socket = connect(Number(new URL(url).port), "127.0.0.1");
  socket.on("error", () => {});
  t.after(() => socket.destroy());
  await once(socket, "connect");
  await close();
});

test("settings that make no sense stop the start", () => {
  assert.throws(() => readConfig({ PORT: "many" }), /PORT must be a number/);
  assert.throws(() => readConfig({ PUBLIC_URL: "ops.example.com" }), /PUBLIC_URL must look like/);
  assert.equal(readConfig({}).host, "127.0.0.1");
});

test("one network counts as one, for old and new addresses", () => {
  assert.equal(networkOf("::ffff:10.0.0.7"), "10.0.0.7");
  assert.equal(networkOf("2001:db8:1:2:aaaa::1"), networkOf("2001:db8:1:2:bbbb::9"));
  assert.notEqual(networkOf("2001:db8:1:2::1"), networkOf("2001:db8:1:3::1"));
});
