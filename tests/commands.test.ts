/* The commands as someone types them, against a real data folder. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { readConfig } from "../src/server/config.ts";
import { startServer } from "../src/server/server.ts";

const PASSWORD = "quiet harbor lamp";

function inNewFolder(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "commands-test-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const env = { ...process.env, DATA_FOLDER: folder };
  const command = (...args: string[]) =>
    new Promise<{ failed: boolean; output: string }>((resolve) => {
      const options = { env, timeout: 10_000 };
      execFile(process.execPath, ["src/server/main.ts", ...args], options, (error, out, problem) =>
        resolve({ failed: error !== null, output: out + problem }),
      );
    });
  const start = async () => {
    const config = { ...readConfig({ PORT: "0" }), dataFolder: folder };
    const server = await startServer(config, { files: new Map() });
    t.after(server.close);
    return server;
  };
  return { folder, command, start };
}

const linkIn = (output: string) => /#\/join\/(\S+)/.exec(output)?.[1] ?? "";

async function post(url: string, path: string, input: object, cookie = "") {
  const response = await fetch(`${url}/api/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ input }),
  });
  const session = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  return { status: response.status, body: await response.json(), session };
}

test("a company is added, saved and put back, and what it replaced is kept", async (t) => {
  const { folder, command, start } = inNewFolder(t);
  assert.match((await command("backup")).output, /There is no data in .* yet/);

  const added = await command("add-company", "Acme", "Olive", "olive@example.com");
  assert.match(added.output, /Added Acme/);
  const first = await start();
  const join1 = { token: linkIn(added.output), password: PASSWORD };
  const { session } = await post(first.url, "account/join", join1);
  await post(first.url, "base/addCustomer", { name: "In the copy" }, session);
  assert.match((await command("backup")).output, /Saved a copy to/);
  const copy = join(folder, "backups", readdirSync(join(folder, "backups"))[0] ?? "");
  await post(first.url, "base/addCustomer", { name: "Too late" }, session);

  const early = await command("restore", copy);
  assert.ok(early.failed);
  assert.match(early.output, /The server is running/);
  assert.ok(!readdirSync(folder).includes("company.db.new"), "no second copy stays behind");
  assert.equal((await post(first.url, "base/customers", {}, session)).body.length, 2);
  await first.close();

  const restored = await command("restore", copy);
  assert.match(restored.output, /Everyone has to sign in again/);
  assert.equal(
    readdirSync(join(folder, "backups")).filter((n) => n.includes("replaced")).length,
    1,
  );
  const second = await start();
  assert.equal((await post(second.url, "base/start", {}, session)).status, 401);
  const owner = { email: "olive@example.com", password: PASSWORD };
  const again = await post(second.url, "account/signIn", owner);
  const { body } = await post(second.url, "base/customers", {}, again.session);
  assert.deepEqual(
    body.map(({ name }: { name: string }) => name),
    ["In the copy"],
  );
});

test("a damaged data file can be replaced, a damaged backup is refused", async (t) => {
  const { folder, command } = inNewFolder(t);
  await command("add-company", "Acme", "Olive", "olive@example.com");
  await command("backup");
  const copy = join(folder, "backups", readdirSync(join(folder, "backups"))[0] ?? "");
  const file = join(folder, "company.db");

  const broken = join(folder, "broken.db");
  writeFileSync(broken, "not a data file at all");
  const before = readFileSync(file);
  const cutOff = join(folder, "cut-off.db");
  writeFileSync(cutOff, readFileSync(copy).subarray(0, 40_000));
  for (const name of [broken, cutOff, join(folder, "missing.db")]) {
    const { failed, output } = await command("restore", name);
    assert.ok(failed);
    assert.match(output, /is not a usable backup.*Nothing was changed/);
  }
  assert.deepEqual(readFileSync(file), before);
  assert.ok(!readdirSync(folder).includes("company.db.new"), "no half copy stays behind");

  writeFileSync(file, "x".repeat(5000));
  assert.equal((await command("restore", copy)).failed, false);
  assert.match((await command("reset-link", "olive@example.com")).output, /For Acme:/);
});

test("a second company and a new link for an owner work while the server runs", async (t) => {
  const { command, start } = inNewFolder(t);
  await command("add-company", "Acme", "Olive", "olive@example.com");
  const { url } = await start();
  const second = await command("add-company", "Birch", "Bo", "bo@example.com");
  const bo = { token: linkIn(second.output), password: PASSWORD };
  const { session } = await post(url, "account/join", bo);
  assert.equal((await post(url, "base/start", {}, session)).body.company.name, "Birch");

  const reset = await command("reset-link", "OLIVE@example.com");
  const olive = { token: linkIn(reset.output), password: "another quiet lamp" };
  assert.equal((await post(url, "account/join", olive)).status, 200);
  assert.ok((await command("reset-link", "nobody@example.com")).failed);
  assert.ok((await command("add-company", "No owner")).failed);
});
