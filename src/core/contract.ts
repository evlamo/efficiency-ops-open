/* What a module is made of. docs/adding-a-module.md explains each part. */
import type { offers as baseOffers } from "./base/links.ts";
import type { baseTables } from "./base/tables.ts";
import type { Day } from "./days.ts";
import type { Infer, Shape } from "./fields.ts";
import type {
  Attention,
  BillableLine,
  Events,
  Figure,
  GuideStep,
  JobWork,
  Links,
  Offers,
  RecordSummary,
  Related,
  RelatedTo,
} from "./links.ts";
import type { Role } from "./roles.ts";
import type { Stamps } from "./storage.ts";

export interface Permission {
  label: string;
  roles: readonly Role[];
}

/** Plain facts about a module. No code, so screens can load it too. */
export interface SchemaFacts {
  /** Lower case letters. Also the folder name, the address and the server route. */
  id: string;
  name: string;
  /** One line, shown next to the on and off switch. */
  summary: string;
  /** Place in the menu. */
  order: number;
  /** Shared records this module works with. They appear in the menu when a module uses them. */
  uses: readonly ("customers" | "jobs")[];
  /** "see" is needed to open the module at all. */
  permissions: { readonly see: Permission } & Readonly<Record<string, Permission>>;
  settings: Shape;
  tables: Readonly<Record<string, Shape>>;
}

export type RowOf<S extends SchemaFacts, T extends keyof S["tables"]> = Infer<S["tables"][T]> &
  Stamps;

export type Company = Infer<typeof baseTables.company> & Stamps;
export type Person = Infer<typeof baseTables.people> & Stamps;
export type Customer = Infer<typeof baseTables.customers> & Stamps;
export type Job = Infer<typeof baseTables.jobs> & Stamps;

export interface Table<R> {
  find(id: string): R | undefined;
  /**
   * Like find, but turns the request down when there is no such row, or when it
   * is no longer at the version the person saw.
   */
  get(id: string, seenVersion?: number): R;
  /** Rows whose fields equal the given ones, oldest first. */
  list(where?: Partial<R>): R[];
  add(values: Omit<R, keyof Stamps>): R;
  /** Pass the version the person saw to refuse the edit if the row has changed since. */
  change(id: string, values: Partial<Omit<R, keyof Stamps>>, seenVersion?: number): R;
  /** Pass the version the person saw to refuse deleting what someone else just changed. */
  remove(id: string, seenVersion?: number): void;
}

export interface BilledLine {
  currency: Company["currency"];
  quantity: number;
  unitCents: number;
  amountCents: number;
}

export interface Claims {
  /** The price on the invoice, even when its module is off. */
  line(ref: string): BilledLine | null;
  /** The ref of the record that holds this work, or null when it is free. */
  holder(ref: string): string | null;
  /** Refused when another record already holds it. */
  take(ref: string, holder: string): void;
  /** Frees everything the record holds, or only the given refs. */
  release(holder: string, refs?: readonly string[]): void;
}

export interface Collected<T> {
  moduleId: string;
  moduleName: string;
  value: T;
}

/** Asks every module that is on and that this person may see. */
export interface Collect {
  attention(): Collected<Attention[]>[];
  figures(): Collected<Figure[]>[];
  related(to: RelatedTo): Collected<Related>[];
  billable(customerId: string): Collected<BillableLine[]>[];
  /** All priced work of one job. Also asks modules that are off, because their work can be billed. */
  workOf(job: Job): JobWork[];
  /** Amounts that use today's currency, including modules that are off. */
  currencyAmounts(): CurrencyAmount[];
  guide(): GuideStep[];
  /** The record behind a ref, or null when it is gone, off or not for this person. */
  describe(ref: string): RecordSummary | null;
  /** The currency of an agreed price, even when its module is off while a draft holds it. */
  currencyOf(ref: string): RecordSummary["currency"];
  /** Only its name, also while its module is off, because history is kept. Null when it is gone. */
  titleOf(ref: string): string | null;
}

export interface ModuleState {
  id: string;
  name: string;
  on: boolean;
  /** Fields of its settings. */
  settings: Shape;
}

type WithoutContext<F> = F extends (ctx: never, ...rest: infer A) => infer R
  ? (...rest: A) => R
  : never;

export type BaseAccess = {
  readonly [K in keyof typeof baseOffers]: WithoutContext<(typeof baseOffers)[K]>;
};

export interface Ctx<S extends SchemaFacts> {
  /** This moment, in UTC. */
  readonly now: string;
  /** Today in the company's time zone. */
  readonly today: Day;
  readonly person: Person;
  readonly company: Company;
  readonly settings: Infer<S["settings"]>;
  readonly tables: { readonly [T in keyof S["tables"] & string]: Table<RowOf<S, T>> };
  /** Customers, jobs and people. Always there. */
  readonly base: BaseAccess;
  readonly links: Links;
  readonly claims: Claims;
  readonly collect: Collect;
  readonly modules: readonly ModuleState[];
  can(permission: keyof S["permissions"] & string): boolean;
  /** Every action that changes something must write at least one line here. */
  history(ref: string, text: string): void;
  /**
   * Turns the action down because what the person had on screen has changed, and
   * says who changed the record last and how. For what a version cannot tell,
   * such as a total that follows the tax rate, "nowIs" says what is true now.
   */
  outOfDate(ref: string, nowIs?: string): never;
  emit<E extends keyof Events>(event: E, payload: Events[E]): void;
  /** Next number in a gapless series. */
  nextNumber(series: string, first: number): number;
}

interface Operation<S extends SchemaFacts, I extends Shape, O> {
  permission: keyof S["permissions"] & string;
  input: I;
  /** Editing a sent paper into a new draft uses the company's currency again. */
  newDraft?: true;
  run(ctx: Ctx<S>, input: Infer<I>): O;
}

export interface Query<S extends SchemaFacts, I extends Shape, O> extends Operation<S, I, O> {
  /** Set when field workers may read this and it holds amounts they entered themselves. */
  ownMoney?: true;
}

export type Action<S extends SchemaFacts, I extends Shape, O> = Operation<S, I, O>;

/** The schema plus two helpers that give queries and actions their types. */
export type Schema<S extends SchemaFacts> = S & {
  query<const I extends Shape, O>(query: Query<S, I, O>): Query<S, I, O>;
  action<const I extends Shape, O>(action: Action<S, I, O>): Action<S, I, O>;
};

export function defineSchema<const S extends SchemaFacts>(facts: S): Schema<S> {
  return { ...facts, query: (query) => query, action: (action) => action };
}

/** One affected record, with an example price and its revision for multi-line papers. */
export interface CurrencyAmount {
  kind: string;
  id: string;
  cents: number;
  revision?: number;
}

/** What a module adds to screens it does not own. Called only when this person may see the module. */
export interface Lists<S extends SchemaFacts> {
  billedLine?(ctx: Ctx<S>, id: string, ref: string): BilledLine | null;
  currencyAmounts?(ctx: Ctx<S>): CurrencyAmount[];
  attention?(ctx: Ctx<S>): Attention[];
  figures?(ctx: Ctx<S>): Figure[];
  related?(ctx: Ctx<S>, to: RelatedTo): Related;
  billable?(ctx: Ctx<S>, customerId: string): BillableLine[];
  guide?(ctx: Ctx<S>): GuideStep[];
  /** Null when the record is gone or not for this person. */
  describe?(ctx: Ctx<S>, id: string): RecordSummary | null;
}

export type Listeners<S extends SchemaFacts> = {
  [E in keyof Events]?: (ctx: Ctx<S>, payload: Events[E]) => void;
};

/** The code behind a module's offers: the same functions, with the context added in front. */
export type OfferCode<S extends SchemaFacts, M extends keyof Offers> = {
  [K in keyof Offers[M]]: Offers[M][K] extends (...rest: infer A) => infer R
    ? (ctx: Ctx<S>, ...rest: A) => R
    : never;
};

/** What one row gets in its new fields, and the line that says so in its history. */
export interface Fill<Row> {
  values: Partial<Row>;
  history: string;
}

/**
 * What rows from an older version get in fields that are new, for each table. Runs once, when the
 * server adds the fields to the data file. Rows it returns null for get the first value of the field.
 */
export type Fills<S extends SchemaFacts> = {
  readonly [T in keyof S["tables"]]?: (
    row: RowOf<S, T>,
    company: Company,
    settings: Infer<S["settings"]>,
    customer: (id: string) => Customer,
  ) => Fill<RowOf<S, T>> | null;
};

/** One thing a person did in the demo story. Run through the real action with the clock turned back. */
export interface SampleStep {
  /** A working day before today, from t.workday(-1) or earlier. */
  day: Day;
  /** Wall clock time at the company. */
  time: string;
  /** Id of a person from the base sample. */
  by: string;
  /** "module.action" */
  run: string;
  input: Record<string, unknown>;
  /** Id for the first record this step creates, so later steps can name it. */
  as?: string;
}

export interface SampleDays {
  /** 0 is today or the next Monday, -1 the last working day before today, 3 three working days ahead. */
  workday(offset: number): Day;
}

export type Sample = (t: SampleDays) => SampleStep[];

// Queries and actions of one module have different inputs and results, so a list of them needs "any" here.
// The engine checks every input against its shape before running, which is what makes this safe.
// biome-ignore lint/suspicious/noExplicitAny: see above
type AnyOperation = Query<any, any, unknown>;
// biome-ignore lint/suspicious/noExplicitAny: an offer is any function that takes the context first
type AnyOffer = (ctx: any, ...rest: any[]) => unknown;

type Operations = Readonly<Record<string, AnyOperation>>;

export interface Module<S extends SchemaFacts, Q extends Operations, A extends Operations> {
  schema: S;
  queries: Q;
  actions: A;
  offers?: Readonly<Record<string, AnyOffer>>;
  lists?: Lists<S>;
  on?: Listeners<S>;
  sample?: Sample;
  fills?: Fills<S>;
}

// biome-ignore lint/suspicious/noExplicitAny: a list of modules mixes schemas, checked in defineModule
export type AnyModule = Module<any, Operations, Operations>;

export function defineModule<
  S extends SchemaFacts,
  const Q extends Operations,
  const A extends Operations,
>(module: Module<S, Q, A>): Module<S, Q, A> {
  return module;
}
