# Adding a module

A module is one folder in `src/modules`. The menu, the Today page, job pages, the server and the demo find it there. You change no other code. Two small things are outside the folder: a guide, and a line in one test for each action that adds something new.

Copy the shape of `src/modules/pipeline`. It is the model for every module: same files, same screens, same tests.

## The folder

| File           | What goes in it                                                                   |
| -------------- | --------------------------------------------------------------------------------- |
| `schema.ts`    | Plain facts: id, name, permissions, settings, tables. No logic                    |
| `rules.ts`     | Pure functions: totals, states, "may this happen". No reading or writing          |
| `queries.ts`   | What screens read. Cannot change anything                                         |
| `actions.ts`   | What people do. Each one happens completely or not at all                         |
| `links.ts`     | What the module offers others, what it listens to, what it adds to shared screens |
| `sample.ts`    | Its part of the demo story, as steps run through the real actions                 |
| `module.ts`    | Puts the parts together (default export)                                          |
| `ui.tsx`       | Lists its screens (default export). The only file the browser adds                |
| `ui/`          | One file per screen                                                               |
| `<id>.test.ts` | Tests of its rules, through real queries and actions                              |
| `README.md`    | One page: what it does, what it replaces, what it does not do                     |

Leave out a file you have nothing for. Also add `docs/try/<id>.md`: five to eight steps in plain words, with what the reader should see.

`queries.ts`, `actions.ts`, `rules.ts`, `links.ts` and `sample.ts` run on the server too. They never import React or a screen. A module never imports from another module. A test checks both.

## schema.ts

```ts
export const parts = defineSchema({
  id: "parts", // lower case letters, same as the folder
  name: "Parts", // shown in the menu
  summary: "Parts you have on hand.",
  order: 35, // place in the menu, see the table below
  uses: ["jobs"], // puts Jobs and Customers in the menu when needed
  permissions: {
    see: { label: "See parts", roles: ["owner", "manager", "field"] },
    edit: { label: "Add parts", roles: ["owner", "manager"] },
  },
  settings: { lowAt: whole("Warn when this few are left", { initial: 5 }) },
  tables: { parts: { name: text("Name"), count: quantity("Count", { min: 0 }) } },
});

export type PartsCtx = Ctx<typeof parts>;
export type Part = RowOf<typeof parts, "parts">;
```

- `see` is required. Without it a person gets nothing from the module: no menu entry, no page, no Today lines.
- Settings appear on the Settings page by themselves, drawn from their fields.
- Tables are created by themselves, in both storages. Every row also has `id`, `version`, `createdAt` and `updatedAt`.
- Adding a field later is safe: existing rows get its starting value. If they need something else, say what in `fills` in `module.ts`, with the line it leaves in their history. It runs once, when the server adds the field. Never change the kind of a field that has shipped. Add a new one.

| Module           | `id`         | `order` |
| ---------------- | ------------ | ------- |
| Pipeline         | `pipeline`   | 10      |
| Scheduling       | `scheduling` | 20      |
| Time and billing | `time`       | 30      |
| Expenses         | `expenses`   | 40      |
| Approvals        | `approvals`  | 50      |
| Invoices         | `invoices`   | 60      |
| Inventory        | `inventory`  | 70      |
| Renewals         | `renewals`   | 80      |

### Fields

From `src/core/fields.ts`. One field description checks the input, makes the column and draws the form.

| Field                                           | Stored as                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `text`, `optionalText`, `longText`, `email`     | Text. An empty one is `""`, never null                              |
| `money`                                         | Whole cents. Name it with `Cents` at the end, a test relies on that |
| `quantity`, `percent`                           | Whole hundredths: 150 is 1.5, 825 is 8.25%                          |
| `whole`, `flag`, `choice`                       | A whole number, true or false, one of a fixed list                  |
| `day`, `time`, `moment`                         | `2026-03-09`, `14:30`, a full UTC timestamp                         |
| `ref(label, "customers" \| "jobs" \| "people")` | Id of a shared record. Draws a picker                               |
| `id`                                            | Id of any other record. Not drawn                                   |
| `picture`                                       | A small PNG, JPEG or WebP as text. At most 200 KB                   |
| `list(label, { ... })`                          | Rows inside the record, such as quote lines                         |
| `optional(field)`                               | Allows null. For dates, numbers and ids                             |

Priced lines have ready-made fields in `src/core/lines.ts`. All sums go through `src/core/money.ts`.

## Queries and actions

```ts
export const actions = {
  usePart: parts.action({
    permission: "see",
    input: { id: id("Part"), version: version(), count: quantity("How many") },
    run(ctx, input) {
      const part = ctx.tables.parts.get(input.id, input.version);
      if (part.count < input.count) refuse("conflict", "There are not that many left.");
      ctx.tables.parts.change(part.id, { count: part.count - input.count });
      ctx.history(`parts/${part.id}`, `Used ${formatHundredths(input.count)}`);
    },
  }),
};
```

Before `run` starts, the engine has checked that the person is active, the module is on, the role is allowed and the input is right. Your code checks everything about the records themselves.

What `ctx` holds:

|                                                      |                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `ctx.tables.<name>`                                  | `find`, `get` (refuses if missing), `list({ field: value })`, `add`, `change`, `remove`. Only this company's rows         |
| `ctx.base`                                           | `customer(id)`, `customers()`, `job(id)`, `jobs({ ... })`, `person(id)`, `people()`, `addJob(...)`, `changeJobState(...)` |
| `ctx.person`, `ctx.company`, `ctx.settings`          | Who is asking, the company, this module's settings                                                                        |
| `ctx.today`, `ctx.now`                               | Never call `new Date()`. The demo and the tests move the clock                                                            |
| `ctx.can("edit")`                                    | For a permission of this module                                                                                           |
| `ctx.history(ref, text)`                             | Needed in every action that changes a row. The engine throws if you forget                                                |
| `ctx.nextNumber(series, first)`                      | The next number, without gaps                                                                                             |
| `ctx.outOfDate(ref, nowIs)`                          | Refuses because the screen was out of date, see below                                                                     |
| `ctx.links`, `ctx.emit`, `ctx.claims`, `ctx.collect` | See below                                                                                                                 |

Rules of the house:

- Refuse with `refuse(kind, message)`. The message is shown to the person, so say what to do. Kinds: `invalid`, `forbidden`, `missing`, `conflict`.
- An action on something that already exists carries what the person had on screen. The next part explains it.
- Never store what can be worked out: "paid", "overdue" and "low" come from records and today's date.
- Closed records are not edited or deleted. Offer an action that corrects them with a reason.
- A query a field worker may use must not return a `...Cents` field. If it holds only amounts they typed in themselves, set `ownMoney: true`. A test checks this.

### When two people work on the same thing

A screen can be older than the records. Someone else may have changed them, or the same person in another tab. So there is one rule:

**An action that changes, decides on, bills, sends or deletes something that already exists carries what the person had on screen. If that is no longer true, it is refused and nothing is written.**

Every row has a `version` that goes up by one with each change. That is what the screen sends back:

1. In the action, put `version: version()` in the input.
2. Pass it on: `get(id, version)`, `change(id, values, version)` or `remove(id, version)`. Each one refuses when the row has changed. The refusal says who changed it and how, if this person may see the record.
3. On the screen, send the `version` of the record that was read: `also={{ id, version }}` on a `Form` or `AskButton`, or in the `input` of an `ActionButton`.

`Form` does the rest. After a refusal it keeps what was typed, reads the record again, and shows "Saved now" under each field that differs. Pressing the button again then saves knowingly. Lines, as on a quote, are put together line by line: a line the person did not touch keeps what someone else saved. If it is unclear which line is which, the form says that saving replaces them all. Never tell people to reload: that loses what they typed.

After a refusal because the page was out of date, presses do not count for two seconds, so the second half of a double press never agrees to something new. The reason stays on the screen until the next press that counts. This works for everything that goes through `useActing`, which `Form`, `AskButton` and `ActionButton` do. If you build your own form, use `useActing` and `SaveButton`.

More to think about:

- **A number that can change by itself.** An invoice total follows the tax rate, and no version of the invoice shows that. Send the number that was shown and compare it. If it differs, call `ctx.outOfDate(ref, "The total is now $1,080.00.")`.
- **A record made of several rows.** A payment is its own row, but it changes what the invoice says. So it also changes the invoice, and sends the version of the invoice.
- **A yes is for exactly what the page showed.** When a record that waits for approval changes, call `ctx.links.approvals?.renew(ref, facts)` to put the new facts on its request, or `withdraw(ref, why)` if it has to be asked again. Listen to `job.changed` if your records take the customer from the job. It also comes while your module is off, because the job can move then and an older page would not know. If a request for your record waits in Approvals, look again at `module.on` too: Approvals may have been off when the record changed.
- **A double click does one thing.** `src/web/presses.ts` takes care of that for every button and link, so a module needs no code for it. A second press at the same place within 0.7 seconds does not count when the first one saved something or was on another button.
- **Adding something new** needs no version. Say so in `tests/seen.test.ts`, with a line such as `"parts.add": ADDS,` in the list at the top. Until then `npm test` fails.

`tests/seen.test.ts` walks over all actions of all modules. It fails when an action asks for no `version`, unless it is on a short list there with a reason in words. It also sends every action a version that is not there, and fails if one goes through. If your own tests press an action without giving a version, add a line for it to `tests/just-read.ts`.

Use `useAction` for every business save. The tab keeps the original request for that person until it gets an answer. A retry uses the same number. A correction checks the number first. The server closes a missing number so a late request cannot slip through. Closing or reloading the tab or pressing Sign out forgets the number. Account actions are separate.

### Money on an older page

Use `money` for amounts, including in a `list`. Pass `typing.currency` and `typing.form` after the input to `run`. Forward both in wrappers. For custom fields see `useKeeping` and Clear in Use parts. Direct callers pass the displayed code after `shownTo` in `engine.run`. Never substitute today’s code. Missing or different codes stop new money saves, including settings, not a check of an existing receipt. A missing code gets reload advice. Plain names need no code. See `tests/shown-money.test.ts`.

For a record with its own currency, return it from `describe`, use `id` in the action and put the form under `InCurrency`. A new draft replacing a sent paper uses company terms instead: mark that action `newDraft: true` and explain any change of currency. For a price that can change with Settings, send the amount shown too. Compare it to the price worked out again in the action, as Invoices does for `shownCents` on picked work.

## Working with other modules

A ref is `"<module id>/<record id>"`, such as `"pipeline/abc"`. It is also the address of the page.

**Offers.** Functions one module lets others call. The types are in `src/core/links.ts`. A module that is off is `undefined`, so always handle that:

```ts
if (ctx.links.approvals) {
  ctx.links.approvals.request({
    ref: `expenses/${expense.id}`,
    kind: "Expense",
    title,
    amountCents,
    reason,
  });
} else {
  // Spell out what happens without Approvals. Never skip the control silently.
}
```

**Events.** `approval.decided` tells the module that asked. Ignore refs that are not yours, and ignore an answer the record no longer waits for. `job.changed` says that a job went to another customer or is billed in another way, so what waits for a yes on it must be looked at again. `work.taken` says that an invoice is about to hold work. Both `job.changed` and `work.released` reach modules that are off. `module.on` is sent after any module is turned on. A module that is off hears nothing else, so any other event may only update what can be worked out again.

**Billed amounts.** For work with a single invoice line, `ctx.claims.line(ref)` reads its quantity, price, amount and currency through `billedLine`, even with Invoices off. Do not rebuild billed amounts from today's settings. People can change that line to anything, so never work out a price of your own record from it. If a price can still follow Settings, keep it on `work.taken`, as Time does with a rate that was missing at approval. `work.released` runs before the line goes away. Count that rate in `currencyAmounts` while the work is held too, since it could be billed again.

**Shared lists.** Each is optional. They are only called for people who may see the module. Settings also calls `currencyAmounts` for modules that are off. Return one entry for each amount that follows the company currency, not prices with their own currency. Include the kind, stable id and cents. For a draft with several lines, give one example and its revision so a second edit requires another look. The core counts saved money settings itself.

| List        | Where it shows                                       | Return                                                                   |
| ----------- | ---------------------------------------------------- | ------------------------------------------------------------------------ |
| `attention` | Today, and the count in the menu                     | What this person should do now. Nothing that never goes away             |
| `figures`   | Today                                                | At most three numbers, counted from records                              |
| `related`   | Job and customer pages                               | Records about `to.jobId` or `to.customerId`, and one next step (`start`) |
| `billable`  | New invoice                                          | Unbilled work of a customer                                              |
| `describe`  | Wherever a ref is shown, and before history is shown | Title and state, or null if this person may not see it                   |
| `guide`     | The demo guide on Today                              | Steps whose `done` is read from records                                  |

The History page names every record. If a title does not say what the record is, let `describe` also give a `fullTitle`, such as "Visit for J-104 Rewire the walk-in cooler".

What `attention`, `related` and `describe` return has a `tone`. It is one of these five words, and the type `Tone` in `src/core/links.ts` refuses any other:

| `tone`    | Use it for                            |
| --------- | ------------------------------------- |
| `neutral` | Nothing to do, such as a draft        |
| `info`    | Moving along, such as sent or booked  |
| `good`    | Finished well, such as paid or won    |
| `warn`    | Someone should act, such as low stock |
| `bad`     | Late, declined or failed              |

Today lists `bad` first, then `warn`, `good`, `info` and `neutral`. The state always has its own word next to the color, so nobody has to tell colors apart.

**Billing work once.** Return every line that could be billed from `billable`, with a `ref` for each piece of work. Work already on an invoice is removed for you, because the invoice holds a claim on its ref. Set `coveredByQuote: true` for ordinary work on a job (hours, parts). It is left out on fixed-price jobs. The price of a quote (a line whose `ref` is the job's `sourceRef`) is left out while the job is cancelled, and Today says so. Set it to `false` for things billed on top, such as an approved expense. Before you change or delete a record that may have been billed, check `ctx.claims.holder(ref)` and refuse if it is not null.

What each module uses and gives:

| Module           | Offers                                                                 | Calls                    | Adds to `billable`                                               |
| ---------------- | ---------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------- |
| Pipeline         |                                                                        | `approvals`              | Price of won, fixed-price deals                                  |
| Scheduling       | `scheduling.visits`                                                    |                          |                                                                  |
| Time and billing |                                                                        | `scheduling`, `invoices` | Approved hours, `coveredByQuote: true`                           |
| Expenses         |                                                                        | `approvals`              | Approved expenses marked billable, `coveredByQuote: false`       |
| Approvals        | `approvals.request`, `renew`, `withdraw`, `waitingFor`, `whyNotDecide` |                          |                                                                  |
| Invoices         | `invoices.hasPriceOf`                                                  |                          | Reads it, and holds the claims                                   |
| Inventory        |                                                                        | `approvals`              | Parts used on jobs, `coveredByQuote: true` unless charged on top |
| Renewals         |                                                                        |                          |                                                                  |

## sample.ts

Steps, not rows. Each runs the real action on that day as that person, so the sample obeys every rule and its history is true.

```ts
export const sample: Sample = (t) => [
  {
    day: t.workday(-3),
    time: "09:00",
    by: "dana",
    run: "parts.addPart",
    input: { name: "Breaker", count: 1200 },
    as: "breaker",
  },
];
```

- `t.workday(-3)` is three working days ago. Every step must be `-1` or earlier. Dates inside the input may be later, such as a visit on `t.workday(2)`.
- `as` names the first record the step makes, so later steps can use it. Names are shared by all modules, so make them specific.
- Steps of all modules are sorted by time and run with every module on.
- Order matters across modules. A step on a job must come after the deal was won.

What is there to build on:

|           |                                                                                                                                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| People    | `rosa` (owner), `dana`, `omar` (office managers), `theo`, `priya`, `marcus`, `lena`, `cal`, `june`, `andre`, `nora`, `wes` (field workers)                                                                                                                                                       |
| Customers | `willow`, `cedar`, `harbor`, `brightside`, `mill`, `garcia`, `novak`, `library`                                                                                                                                                                                                                  |
| Jobs      | `garcia-charger-job` (fixed, won at -36), `cedar-kitchen-job` (fixed, won at -22), `mill-cooler-job` (time and materials, won at -8), `cafe-panel` (fixed, won at -7), `novak-breaker`, `harbor-lights`, `mill-outage`, `garcia-heatpump` (time and materials, added at -9, -7, -3 16:30 and -2) |
| Deals     | `willow-lighting` is ready to send. The demo guide follows it from quote to paid                                                                                                                                                                                                                 |

The visitor can switch between Rosa, Dana and Theo, so give each of them something to see.

Guide steps: 10 approve the discount, 20 send the quote, 30 win the deal, 40 book the visit, 50 log hours, 60 use parts, 70 create the invoice, 80 send it, 90 record the payment, 100 switch a module off. Use the free numbers if your module belongs to that job. It is the job whose `sourceRef` is `pipeline/willow-lighting`, so read `done` from that job and return no step while it does not exist. Skip the guide if it does not.
