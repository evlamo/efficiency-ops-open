import { formatDay } from "../../core/days.ts";
import { DECIDED_ALONE } from "../../core/deciding.ts";
import { flag, id, list, money, optional, ref, text, version } from "../../core/fields.ts";
import { formatMoney } from "../../core/money.ts";
import { refuse } from "../../core/refusal.ts";
import {
  BILLED,
  getVisible,
  hasQuote,
  isAlone,
  isBilled,
  isFixedPrice,
  refTo,
  whyNot,
  whyNotChange,
} from "./queries.ts";
import { changeText, type Decision, hoursOf, hoursText, problemsWith } from "./rules.ts";
import { type Entry, entryInput, type TimeCtx, time } from "./schema.ts";

const LOOK_AGAIN = "Some fields need another look.";
const which = { id: id("Hours"), version: version() };

/** Refuses hours that cannot be right. "exceptId" is the entry being edited. */
function checkDetails(
  ctx: TimeCtx,
  personId: string,
  details: Pick<Entry, "jobId" | "day" | "hours">,
  exceptId?: string,
): void {
  if (ctx.base.job(details.jobId).state === "cancelled") {
    refuse("conflict", "This job was canceled, so you cannot log hours on it.");
  }
  const restOfDay = ctx.tables.entries
    .list({ personId, day: details.day })
    .filter((entry) => entry.id !== exceptId);
  const limits = { today: ctx.today, alreadyLogged: hoursOf(restOfDay) };
  const problems = problemsWith(details, limits);
  if (Object.keys(problems).length > 0) refuse("invalid", LOOK_AGAIN, problems);
}

/** Approved hours stay as they are until the office reopens them. */
function getChangeable(ctx: TimeCtx, entryId: string): Entry {
  const entry = getVisible(ctx, entryId);
  const reason = whyNotChange(ctx, entry);
  if (reason) refuse("conflict", reason);
  return entry;
}

function getWaiting(ctx: TimeCtx, entryId: string): Entry {
  const entry = ctx.tables.entries.get(entryId);
  if (entry.state !== "waiting") {
    refuse("conflict", "Some of these hours are no longer waiting. Check the list and try again.");
  }
  return entry;
}

function checkDecider(ctx: TimeCtx, decision: Decision, entry: Entry): void {
  const reason = whyNot(ctx, decision, entry);
  if (reason) refuse("forbidden", reason);
}

/** Adds to the history when nobody else could decide. */
function decided(ctx: TimeCtx, decision: Decision, entry: Entry, what: string): string {
  return isAlone(ctx, decision, entry) ? `${what}. ${DECIDED_ALONE}` : what;
}

function approvalText(ctx: TimeCtx, entry: Entry): string {
  const fixed = hasQuote(ctx, entry) ? "covered by the quote" : "part of a fixed price";
  const cost = isFixedPrice(ctx, entry) ? fixed : "charged to the customer";
  const what = entry.charge ? `Approved, ${cost}` : "Approved, not charged to the customer";
  return decided(ctx, "approve", entry, what);
}

/** Nobody has decided yet, or no longer. */
const UNDECIDED = { state: "waiting", rateCents: null, approvedBy: null } as const;

export const actions = {
  log: time.action({
    permission: "see",
    input: { ...entryInput, personId: optional(ref("Who", "people")) },
    run(ctx, { personId, ...details }) {
      const whose = personId ?? ctx.person.id;
      if (whose !== ctx.person.id && !ctx.can("approve")) {
        refuse("forbidden", "You can only log your own hours.");
      }
      const person = ctx.base.person(whose);
      if (!person.active) {
        refuse("invalid", LOOK_AGAIN, { personId: "This person no longer has access." });
      }
      checkDetails(ctx, whose, details);
      const entry = ctx.tables.entries.add({
        ...details,
        ...UNDECIDED,
        personId: whose,
        enteredBy: ctx.person.id,
        charge: true,
        reason: "",
      });
      ctx.history(refTo(entry), `Logged ${hoursText(entry.hours)} for ${person.name}`);
      return { id: entry.id };
    },
  }),

  edit: time.action({
    permission: "see",
    input: { ...entryInput, ...which },
    run(ctx, { id: entryId, version: seen, ...details }) {
      const before = getChangeable(ctx, entryId);
      checkDetails(ctx, before.personId, details, entryId);
      const values = { ...details, ...UNDECIDED, enteredBy: ctx.person.id, reason: "" };
      const after = ctx.tables.entries.change(entryId, values, seen);
      const withJob = (entry: Entry) => ({
        ...entry,
        jobNumber: ctx.base.job(entry.jobId).number,
      });
      ctx.history(refTo(after), changeText(withJob(before), withJob(after)));
    },
  }),

  remove: time.action({
    permission: "see",
    input: which,
    run(ctx, input) {
      const entry = getChangeable(ctx, input.id);
      ctx.tables.entries.remove(entry.id, input.version);
      const { name } = ctx.base.person(entry.personId);
      ctx.history(
        `jobs/${entry.jobId}`,
        `Removed ${hoursText(entry.hours)} logged for ${name} on ${formatDay(entry.day)}`,
      );
    },
  }),

  /** All or nothing, for exactly the entries and versions the approver saw. */
  approve: time.action({
    permission: "approve",
    input: {
      entries: list("Hours", { ...which, charge: flag("Charge the customer", true) }, { min: 1 }),
      rateCents: money("Rate shown", { min: 0 }),
    },
    run(ctx, { entries, rateCents }) {
      for (const { id: entryId, version: seen } of entries) ctx.tables.entries.get(entryId, seen);
      const { hourlyRateCents } = ctx.settings;
      if (hourlyRateCents !== rateCents) {
        const now = formatMoney(hourlyRateCents, ctx.company.currency);
        ctx.outOfDate("settings/modules", `The hourly rate is now ${now}.`);
      }
      for (const { id: entryId, version: seen, charge } of entries) {
        checkDecider(ctx, "approve", getWaiting(ctx, entryId));
        const values = {
          state: "approved",
          charge,
          rateCents: hourlyRateCents || null,
          approvedBy: ctx.person.id,
          reason: "",
        } as const;
        const approved = ctx.tables.entries.change(entryId, values, seen);
        ctx.history(refTo(approved), approvalText(ctx, approved));
      }
    },
  }),

  sendBack: time.action({
    permission: "approve",
    input: { ...which, reason: text("What should they check?", { max: 300 }) },
    run(ctx, { id: entryId, version: seen, reason }) {
      const entry = getWaiting(ctx, entryId);
      checkDecider(ctx, "correct", entry);
      ctx.tables.entries.change(entryId, { state: "sentBack", reason }, seen);
      ctx.history(refTo(entry), decided(ctx, "correct", entry, `Sent back: ${reason}`));
    },
  }),

  reopen: time.action({
    permission: "approve",
    input: { ...which, reason: text("Why reopen them?", { max: 300 }) },
    run(ctx, { id: entryId, version: seen, reason }) {
      const entry = ctx.tables.entries.get(entryId);
      if (entry.state !== "approved") refuse("conflict", "These hours are not approved.");
      if (isBilled(ctx, entry)) refuse("conflict", BILLED);
      checkDecider(ctx, "correct", entry);
      ctx.tables.entries.change(entryId, { ...UNDECIDED, reason }, seen);
      ctx.history(refTo(entry), decided(ctx, "correct", entry, `Reopened: ${reason}`));
    },
  }),
};
