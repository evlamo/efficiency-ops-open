/*
 * How modules reach each other without importing each other. There are three ways:
 *
 * 1. Offers: functions one module lets others call, through ctx.links.
 * 2. Events: facts told to every module that is on.
 * 3. Shared lists: what each module adds to Today, job pages, customer pages and new invoices.
 *
 * Who uses what:
 *
 *   Pipeline    calls approvals. Adds quotes to billable.
 *   Scheduling  offers visits. Lists jobs without a date under attention.
 *   Time        calls scheduling and invoices. Adds approved hours to billable.
 *   Expenses    calls approvals. Adds approved, billable costs to billable.
 *   Approvals   offers requests. Sends approval.decided.
 *   Invoices    reads billable. Holds billed work through ctx.claims. Offers which prices are billed.
 *   Inventory   calls approvals for reorders. Adds parts used to billable.
 *   Renewals    uses only attention and figures.
 */
import type { Day } from "./days.ts";

/** A question for someone who may decide it. */
export interface ApprovalAsk {
  /** The record that is waiting, such as "expenses/abc". One open request per record. */
  ref: string;
  /** What kind of request this is, such as "Discount" or "Expense". */
  kind: string;
  title: string;
  /** Decides whether a manager may say yes or only the owner. */
  amountCents: number;
  reason: string;
  /** How the amount fits into something bigger, for the one who decides. The last one is the total. */
  sums?: { label: string; cents: number }[];
}

export interface Visit {
  jobId: string;
  day: Day;
  start: string;
  end: string;
  /** Real time between start and end, in hundredths of an hour. */
  hours: number;
}

/**
 * Functions each module offers. The types live here, so a caller can be written
 * before the module that answers. A module outside this repository can add its
 * own from its folder with: declare module "../../core/links.ts" { interface Offers { ... } }
 */
export interface Offers {
  approvals: {
    request(ask: ApprovalAsk): void;
    /**
     * Puts the new facts on an open request, so an older page can no longer decide it.
     * Does nothing if there is none, or if it already says the same.
     */
    renew(ref: string, facts: Pick<ApprovalAsk, "title" | "amountCents" | "reason">): void;
    /** Takes back an open request because its record changed. Does nothing if there is none. */
    withdraw(ref: string, why: string): void;
    /** Refs of one module's records that still have an open request. */
    waitingFor(moduleId: string): string[];
    /**
     * Why this person may not decide something like this, limits included. Null when they may.
     * For a module that decides on a record itself because it never became a request.
     */
    whyNotDecide(ask: { ref: string; askedBy: string; amountCents: number }): string | null;
  };
  scheduling: {
    /** A person's visits that start on one day, earliest first. Cancelled ones are left out. */
    visits(personId: string, day: Day): Visit[];
  };
  invoices: {
    /** Whether an invoice started from this job holds a price typed by hand. Void ones do not count. */
    hasPriceOf(jobId: string): boolean;
  };
}

export interface Events {
  /** A person said yes or no. The module that asked updates its record, and ignores other refs. */
  "approval.decided": { ref: string; approved: boolean; reason: string; decidedBy: string };
  /**
   * A job went to another customer, or is billed in another way. What still waits for a yes on it
   * must be looked at again. "what" says it in words, such as "J-101 is now for Cedar Cafe". It
   * reaches modules that are off too, so only touch your own records and expect no links.
   */
  "job.changed": { id: string; what: string };
  /** A module was just turned on. The place to catch up on what it missed. */
  "module.on": { id: string };
}

/** Offers of the modules that are on. A module that is off is undefined, so callers must handle it. */
export type Links = { readonly [M in keyof Offers]?: Offers[M] };

/** How urgent or settled something is. Screens turn this into a color and an icon. */
export type Tone = "neutral" | "info" | "good" | "warn" | "bad";

/** A record as other screens show it. "ref" is also its address in the app. */
export interface RecordSummary {
  ref: string;
  title: string;
  /** Its name in a list of all kinds of records, when the title alone does not say what it is. */
  fullTitle?: string;
  state: string;
  tone: Tone;
  day?: Day | null;
  amountCents?: number;
  /** Stands where the amount will be, such as "No quote yet". */
  note?: string;
}

/** Something this person should deal with. */
export interface Attention {
  ref: string;
  text: string;
  detail: string;
  tone: Tone;
}

/** A number counted from records, for the Today page. "path" is where to see what is behind it. */
export interface Figure {
  label: string;
  value: number;
  kind: "count" | "money" | "hours";
  path: string;
}

/** What a module knows about one job or one customer. */
export interface Related {
  records: RecordSummary[];
  /** The one thing to do next here, such as "Log hours". */
  start?: { label: string; path: string };
}

export type RelatedTo = { jobId: string; customerId: string } | { customerId: string };

/** Work that can be put on an invoice. Several lines may share one ref and are billed together. */
export interface BillableLine {
  ref: string;
  jobId: string | null;
  description: string;
  quantity: number;
  unitCents: number;
  taxable: boolean;
  /** True for ordinary work on a job, which is not billed again when the job has a fixed price. */
  coveredByQuote: boolean;
  /** The tax rate the customer already accepted on a quote. Left out when the rate of the day counts. */
  taxPercent?: number;
}

/** Work of one job, also when it is on an invoice already or is not offered for one. */
export interface JobWork extends BillableLine {
  /** The invoice it is on, or null. */
  holder: string | null;
}

/** A step of the demo guide. "done" must be read from records. */
export interface GuideStep {
  order: number;
  text: string;
  path: string;
  done: boolean;
}
