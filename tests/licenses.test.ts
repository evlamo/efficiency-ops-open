/* The licenses of what we include have to travel with the app, so the server hands them out too. */
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readAppFiles } from "../src/server/files.ts";

const PUBLIC = new URL("../public/", import.meta.url);

test("the server hands out the licenses of what it includes", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "ops-files-"));
  t.after(() => rmSync(folder, { recursive: true }));
  cpSync(PUBLIC, folder, { recursive: true });
  const file = readAppFiles(folder).get("/licenses.txt");
  assert.equal(file?.type, "text/plain; charset=utf-8");
  for (const owner of [
    "Copyright (c) 2026 Evan LaMontagne",
    "Meta Platforms",
    "Lucide Icons",
    "Cole Bemis",
    "Instrument Sans",
  ]) {
    assert.ok(file.body.includes(owner), owner);
  }
});

test("the license list holds our own license word for word", () => {
  const list = readFileSync(new URL("licenses.txt", PUBLIC), "utf8");
  assert.ok(list.includes(readFileSync(new URL("../LICENSE", import.meta.url), "utf8")));
});
