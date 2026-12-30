# Efficiency Ops: how it is built

## Stack

- **One package**, npm, Node 24.12 or newer. No monorepo tools.
- **Node runs the TypeScript directly** (type stripping), so the server has no build step.
- **Server: Node's standard library only** (`node:http`, `node:sqlite`, `node:crypto`). No packages run on the server.
- **Browser: React, lucide icons, one self-hosted font.** Vite builds it. Plain CSS with tokens. No component library, no router package, no data library.
- **Tests: `node --test` for logic and server, Playwright for the browser.**
- **Biome** for lint and format, one tool instead of two.

Every package, and why it is there. None of them runs on the server, and only the first three reach the browser:

| Package                | Why                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `react`                | Draws the screens                                                                  |
| `react-dom`            | Puts what React draws on a web page. React does not work in a browser without it   |
| `lucide-react`         | The icons. Only the ones in use end up in the build                                |
| `vite`                 | Builds the browser files and runs the demo while you work on it                    |
| `@vitejs/plugin-react` | Lets Vite read React files and keep what you typed on the page when a file changes |
| `typescript`           | Checks the types. Node runs the files without it                                   |
| `@types/node`          | Tells TypeScript what Node offers                                                  |
| `@types/react`         | Tells TypeScript what React offers                                                 |
| `@types/react-dom`     | The same for React DOM                                                             |
| `@biomejs/biome`       | Lint and format                                                                    |
| `@playwright/test`     | Runs the browser tests, because Node's own test runner cannot open a page          |
| `@axe-core/playwright` | Checks each page the browser tests open for contrast, names and labels             |

What is written here instead of installed, and why: the router (hash routes, about 60 lines, no server rules needed on GitHub Pages), field checks (one description gives input checks, table columns and settings forms), the HTTP layer (one POST route shape). If any of these grows past that, swap in the usual library.

## The one idea that makes both modes work

Every change and every read goes through one function:

```
engine.run(who, "invoices", "recordPayment", input)
```

It checks, in this order: is the person active, is the module on, is the role allowed, is the input valid. Then it runs the code inside one transaction, writes the history, and commits or undoes everything.

- **Demo:** the browser calls `engine.run` directly. Storage is a map in memory, saved to `localStorage`.
- **Server:** `POST /api/invoices/recordPayment` calls the same `engine.run`. Storage is SQLite.

Business code is ordinary synchronous TypeScript that talks to a small table interface. Both storages pass the same test suite. There is no second version of any rule.

## Files

```
src/core/          engine, fields, storage, money, days, module contract, links
src/core/base/     people, customers, jobs, company, history: same contract, always on
src/modules/<id>/  one folder per module, all with the same shape
src/server/        http, accounts, sqlite storage, commands
src/web/           app shell, ui kit, demo client, server client
tests/             engine, storage, combinations, separation, server, browser
```
Every module folder:

```
schema.ts    facts, permissions, settings, tables
rules.ts     pure functions: totals, states
queries.ts   what screens read
actions.ts   what people do
links.ts     what it offers other modules and adds to shared lists
sample.ts    its part of the demo story
module.ts    puts the above together (default export)
ui.tsx       lists its screens (default export)
ui/          one file per screen
<id>.test.ts, README.md
```
The server and the demo load `module.ts`. Only the browser build loads `ui.tsx`. Rules never import React and modules never import each other; a test enforces both. The registry finds modules by listing folders, so the app needs no other edit for a new one. One test does: a list of the actions that add something new.

An action that changes data but writes no history fails. The engine checks that, not a reviewer.

## How modules link, and what happens when one is off

1. **Offers.** `ctx.links.approvals?.request(...)`. Undefined when that module is off, so TypeScript makes the caller handle it. Each module declares the types of its own offers inside its own folder (interface merging).
2. **Collected lists.** The engine asks every module that is on: needs attention, related records, billable work, planned work, guide steps. Job page, Today and new invoice are built this way, so no screen names another module.
3. **Events.** Three: `approval.decided`, `job.changed` and `module.on`. A module that is off hears only `job.changed`, because no record says afterwards that a job had another customer. The others may only update what can be worked out again from records, and `module.on` is where a module catches up.
4. **References are paths.** `pipeline/abc123` is both the stored reference and the address of the page.
5. **Billed-once ledger.** Core table `claims`, one live claim per piece of work. It is in the core so work stays locked even while Invoices is off.

Turning a module off never deletes. Its routes answer 404, its queries are refused, its events are not delivered, except that a job changed. An approval whose source module is off cannot be decided until it is back, so no event is lost.

## Data model

Every table has `company_id, id, version, created_at, updated_at`. The storage given to module code is already limited to one company and offers no way to name another.

- **Core:** company, people, customers, jobs, history (database triggers refuse edits), claims, counters, requests (repeat protection)
- **Server only, not reachable from module code:** logins (one for each person with access, so one email can be in several companies), sessions, invites
- **Pipeline:** deals (quote lines inside the row)
- **Approvals:** requests
- **Invoices:** invoices (lines inside the row, frozen when sent), payments
- Money is whole cents. Quantities are whole hundredths. Tax and discounts are whole hundredths of a percent.
- One rounding rule: each line is rounded half up to a cent, a discount becomes its own negative line, then tax is worked out once on the taxable sum and rounded half up. The total is always the sum of what is printed.
- Pictures are PNG, JPEG or WebP, checked by content, shrunk in the browser, at most 200 KB. No SVG.
- Dates are `YYYY-MM-DD` in the company's time zone. Moments are UTC.
- "Paid", "partly paid" and "late" are worked out from payments and dates, never stored.
- New fields are added to an existing file on start, after an automatic backup. A field that changed type stops the start.
- Every action on an existing record carries the version the person saw; if it changed since, the action is refused and nothing is written. A test walks over all actions to check it.
- A save also carries the person whose name is on the screen. It is only compared with the session: the session alone decides who acts.
- Each save has a receipt key, kept until a clear answer comes. The same key does the same thing once. The same key with other content is refused, and says what the first one saved.

## Server safety

Random session token in an HttpOnly, SameSite=Strict cookie (Secure over HTTPS), stored hashed, ends after 12 idle hours or 14 days. There is no signing secret at all, so there is nothing to configure, leak or leave at a default. scrypt passwords. Wrong logins wait longer each time, counted per account and address together, with a wider cap per address. A trusted-proxy setting makes that work behind one. JSON bodies only, size limited, same-origin check. Strict content security policy. Listens on this computer only unless told otherwise.

## Brand and design tokens

The brand is a few fields on the company row. The browser turns the accent into three tokens per theme (fill, text on the fill, and text or links on the page), moving its lightness until each reaches a contrast of 4.5 to 1. The server puts the tab title and icon into the page it sends, and offers the brand to the sign-in and invite pages.

`data/brand.json` is read on first start, when no company exists yet: it brands the setup page and fills in the new company.

All colors live in `src/web/styles/tokens.css`. The product name lives in one file. A test fails if a color or the product name appears anywhere else, apart from the default accent in `src/core/default-accent.ts` and the code that works out readable shades.

## Demo data

Each module lists steps such as "8 working days ago, Dana sends this quote". The engine sorts all steps by time and runs the real actions with the clock set back. So the sample obeys every rule and its history is true. Steps count in working days, so office work never lands on a weekend. Saving is off while it builds.

A saved demo remembers the shape of its tables and the day it was built. If the tables changed, or it is unchanged and from an earlier day, it is rebuilt. If something was changed in it before an update, the page says that it started over. Two tabs stay in step through the browser's storage event. They save one after another with the browser's Web Locks. In a browser without them, each save looks whether it is still there a moment later, and is refused if another tab wrote over it. If the browser refuses to save, the demo keeps working in memory and says so.

## Test plan

| What                                 | How                                                                                                                                               |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money, dates, fields, color contrast | unit tests                                                                                                                                        |
| Storage                              | one suite run on both, plus the same random run of changes on each with the results compared                                                      |
| Module rules                         | tests next to each module, through `engine.run`                                                                                                   |
| Roles                                | every query and action tried by every role against its declared roles; every query run as a field worker and checked for money it should not show |
| Company separation                   | every query and action tried with another company's ids                                                                                           |
| Combinations                         | every on or off mix of modules, every query, Today, job page                                                                                      |
| Server                               | real HTTP: login, limits, expiry, invites, routes of modules that are off, backup, upgrade of an older file                                       |
| The code itself                      | colors and the product name in one place, modules that do not import each other                                                                   |
| Browser                              | main paths in the demo (served from a subfolder) and against the server, with an accessibility scan                                               |
| Not automated yet                    | the main path with only the keyboard, 375 px width on every screen, print to PDF, a second brand on every screen after signing in                 |
