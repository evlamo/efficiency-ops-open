/* The demo: the real engine, running in this browser on a made-up company. */
import { DEMO_PEOPLE, sampleCompany } from "../../core/base/sample.ts";
import type { Person } from "../../core/contract.ts";
import { dayOf, daysBetween } from "../../core/days.ts";
import { createEngine } from "../../core/engine.ts";
import { randomId } from "../../core/random.ts";
import { Refusal } from "../../core/refusal.ts";
import { ROLE_NAMES } from "../../core/roles.ts";
import { buildSample, SAMPLE_COMPANY_ID } from "../../core/sample.ts";
import { createMemoryStorage } from "../../core/storage.ts";
import type { Client } from "../client.ts";
import { demoModules } from "./modules.ts";
import {
  hasOldChanges,
  inTurn,
  readSaved,
  SAVED_KEY,
  type SavedDemo,
  shapeOf,
  writeSaved,
} from "./saved.ts";

const OLD_AFTER_DAYS = 7;
const modules = demoModules;
const shape = shapeOf(modules);
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const today = () => dayOf(new Date(), timeZone);

function build(): SavedDemo {
  const storage = createMemoryStorage();
  buildSample({ modules, storage, now: new Date(), timeZone });
  const data = storage.dump();
  return { shape, builtOn: today(), changed: false, personId: sampleCompany.ownerId, data };
}

/** What was saved, unless it was never touched and its dates are from an earlier day. */
function find(): SavedDemo | null {
  const saved = readSaved(shape);
  return saved && (saved.changed || saved.builtOn === today()) ? saved : null;
}

/** Enough to find a save again after a few others came on top of it. */
const KEPT_SAVES = 20;
const lastSave = ({ saves = [] }: SavedDemo) => saves.at(-1);

export function createDemoClient(): Client {
  const hadOldChanges = hasOldChanges(shape);
  const found = find();
  let state = found ?? build();
  // Not the last save in "state": that one is not there when the browser is full.
  let lastSeen = lastSave(state);
  let storage = createMemoryStorage(state.data);
  let engine = createEngine({ modules, storage });
  const listeners = new Set<(atOnce?: boolean) => void>();

  function load(next: SavedDemo): void {
    state = next;
    lastSeen = lastSave(next);
    storage = createMemoryStorage(next.data);
    engine = createEngine({ modules, storage });
  }

  function save(change: Partial<SavedDemo>): void {
    const saves = [...(state.saves ?? []), randomId()].slice(-KEPT_SAVES);
    state = { ...state, ...change, saves, data: storage.dump() };
    demo.saves = writeSaved(state);
    if (demo.saves) lastSeen = lastSave(state);
  }

  /** Takes over what another tab saved since this one last looked. */
  function catchUp(): boolean {
    const saved = readSaved(shape);
    if (!saved || lastSave(saved) === lastSeen) return false;
    load(saved);
    return true;
  }

  /** Changes what is saved, on top of what any other tab saved before. */
  function change<T>(work: () => T): Promise<T> {
    let mine: string | undefined;
    const act = () => {
      catchUp();
      const result = work();
      mine = lastSave(state);
      return result;
    };
    return inTurn(act, () => {
      const saved = readSaved(shape);
      if (!demo.saves || !saved || !mine || saved.saves?.includes(mine)) return;
      load(saved);
      throw new Refusal(
        "conflict",
        "Another tab saved at the same moment, so nothing was saved here. Check what is here now, then try again.",
        {},
        { isStale: true },
      );
    });
  }

  /** For the bar on top: no reason to show, because the bar says itself how things are now. */
  async function control(work: () => void): Promise<boolean> {
    try {
      await change(work);
      return true;
    } catch (error) {
      if (error instanceof Refusal) return false;
      throw error;
    } finally {
      tell(true);
    }
  }

  const tell = (atOnce?: boolean) => {
    for (const listener of listeners) listener(atOnce);
  };

  const demo = {
    people: DEMO_PEOPLE.map((id) => {
      const person = storage.find(SAMPLE_COMPANY_ID, "base_people", id) as Person | undefined;
      return { id, name: person?.name ?? id, role: ROLE_NAMES[person?.role ?? "field"] };
    }),
    get personId() {
      return state.personId;
    },
    switchPerson: (personId: string) => control(() => save({ personId })),
    setModule(id: string, on: boolean) {
      const owner = { companyId: SAMPLE_COMPANY_ID, personId: sampleCompany.ownerId };
      return control(() => {
        engine.run(owner, "base", "setModule", { id, on });
        save({ changed: true });
      });
    },
    reset: () =>
      control(() => {
        load(build());
        save({});
        demo.startedOver = false;
      }),
    saves: true,
    startedOver: hadOldChanges,
    get isOld() {
      return state.changed && daysBetween(state.builtOn, today()) > OLD_AFTER_DAYS;
    },
  };
  /** Keeps the new company, unless a tab that was opened together with this one did so first. */
  function start(): void {
    const first = find();
    if (first) load(first);
    else save({});
  }
  if (!found) inTurn(start, () => catchUp()).then(() => tell());

  // Another tab of the same browser saved a change.
  window.addEventListener("storage", (event) => {
    if (event.key === SAVED_KEY && catchUp()) tell();
  });

  return {
    demo,
    async run(moduleId, name, input, receiptKey, shownTo, shownCurrency) {
      const act = () => {
        const who = { companyId: SAMPLE_COMPANY_ID, personId: state.personId };
        return engine.run(who, moduleId, name, input, receiptKey, shownTo, shownCurrency);
      };
      if (!receiptKey) return act();
      return change(() => {
        const result = act();
        save({ changed: true });
        return result;
      });
    },
    onOutsideChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
