import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, isWeekend } from "../src/core/days.ts";
import { sampleAt, storages } from "./support.ts";

test("the demo company can be built on any day of the week, at any hour", () => {
  for (let offset = 0; offset < 7; offset += 1) {
    const day = addDays("2026-12-28", offset);
    for (const time of ["05:30", "17:00"]) {
      const now = new Date(`${day}T${time}:00Z`);
      const { storage } = sampleAt(now);
      const history = storage.list("sample", "base_history");
      assert.ok(history.length > 40);
      for (const { createdAt, text } of history) {
        assert.ok(new Date(createdAt) < now, `${text} is in the future`);
        const local = new Date(new Date(createdAt).getTime() - 5 * 3_600_000).toISOString();
        assert.ok(!isWeekend(local.slice(0, 10)), `${text} happened on a weekend`);
      }
    }
  }
});

test("the demo company is the same in both storages, and quick to build", () => {
  const now = new Date("2026-03-11T15:00:00Z");
  const started = performance.now();
  const [memory, sqlite] = Object.values(storages).map((open) => sampleAt(now, open()).storage);
  assert.ok(performance.now() - started < 3000);
  for (const table of ["base_history", "base_jobs", "pipeline_deals", "approvals_requests"]) {
    assert.deepEqual(memory?.list("sample", table), sqlite?.list("sample", table));
  }
});
