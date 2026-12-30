# Contributing

Bug reports, fixes and honest reports from real companies are all welcome. The most useful thing right now is a day of real work that does not fit, described without real names or amounts.

## Reporting a problem

[Open an issue](https://github.com/evlamo/efficiency-ops-open/issues) with what you pressed, what you expected, what happened, and your role (owner, office manager or field worker). Say whether it was the demo or your own server. If you can, make it happen in the demo first: press **Reset demo**, then list the steps.

Issues are public. Never attach your data file, a backup or a screenshot with real customers in it.

For a security problem, follow [SECURITY.md](SECURITY.md) instead.

## Setting up

You need [Node.js](https://nodejs.org/) 24.12 or newer.

```sh
git clone https://github.com/evlamo/efficiency-ops-open.git
cd efficiency-ops-open
npm ci
npm run dev
```

`npm run dev` runs the demo at http://localhost:4360 and reloads as you work.

| Command                | What it does                                                                    |
| ---------------------- | ------------------------------------------------------------------------------- |
| `npm run dev`          | The demo, with live reload                                                      |
| `npm run demo`         | Builds the demo and serves it                                                   |
| `npm start`            | Builds and runs the server, with real sign-in                                   |
| `npm test`             | Tests of the rules and the server                                               |
| `npm run test:browser` | Tests in a real browser. Run `npm run build:app` and `npm run build:demo` first |
| `npm run format`       | Puts the code in the shared format                                              |
| `npm run check`        | Everything: format, types, both builds and all tests                            |

The browser tests need Chromium once: `npx playwright install chromium`. They use port 4360, so stop the demo and the server first.

## Where things are

| Folder        | What is in it                                                          |
| ------------- | ---------------------------------------------------------------------- |
| `src/core`    | The rules engine, money, dates, storage, and what every module can use |
| `src/modules` | One folder for each module, all with the same shape                    |
| `src/server`  | The server: sign-in, the data file, backups                            |
| `src/web`     | The screens and the parts they share                                   |
| `tests`       | Tests that go across modules                                           |

[How it is built](docs/plan.md) gives the reasons. [Adding a module](docs/adding-a-module.md) is the full guide to a module.

## Rules that keep it sound

- **Every rule lives in one place.** The demo and the server run the same code. Hiding a button is never the only protection.
- **Money is whole cents.** All sums go through `src/core/money.ts`.
- **Work is billed once.** Offer it with a ref, and let the invoice hold the claim.
- **No one approves their own request,** unless no one else in the company could.
- **Field workers never receive a price,** not even hidden in the data.
- **Every change writes history.** The engine refuses one that does not.
- **A module works with every other module off,** and never imports another one.
- **Screens stay bare.** One main action, short labels, nothing that does not come from a record.

## Pull requests

Keep each one to a single change, and say what you saw before and after. Add a test that fails without your fix. If a screen changes, include a picture of it wide and at phone width.

Please open an issue before starting a new module or adding a package. No packages run on the server, and it should stay that way.

Screens and docs use plain words and no em dashes. Do not claim something was tested unless it was.

By contributing you agree that your work is released under the MIT license.
