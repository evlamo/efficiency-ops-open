# Efficiency Ops

Business tools for small service companies, such as electricians, HVAC, landscapers and cleaners. Turn on only the parts you need. A won deal becomes a job. Bill the agreed price in the currency of the quote, or bill for hours and parts on a time and materials job.

Free, MIT licensed, and it runs on your own computer. There is no account to create with us, and no tracking.

**[Try the demo](https://evlamo.github.io/efficiency-ops-open/)** with a made-up company. No sign-up. Your changes stay in your browser.

![The Today page of the made-up company, with what needs attention first](docs/images/today.png)

## The eight modules

Each one can be turned off without losing its records. Every guide takes a few minutes in the demo.

| Module                                         | What it does                                                      | Try it                          |
| ---------------------------------------------- | ----------------------------------------------------------------- | ------------------------------- |
| [Pipeline](src/modules/pipeline/README.md)     | Deals and quotes. A won deal becomes a job                        | [Guide](docs/try/pipeline.md)   |
| [Scheduling](src/modules/scheduling/README.md) | Who works where, and when. No double booking                      | [Guide](docs/try/scheduling.md) |
| [Time and billing](src/modules/time/README.md) | Hours on a job, approved once, billed once                        | [Guide](docs/try/time.md)       |
| [Expenses](src/modules/expenses/README.md)     | Expenses with receipts, reimbursed or billed to the customer      | [Guide](docs/try/expenses.md)   |
| [Approvals](src/modules/approvals/README.md)   | Discounts, expenses and orders that need approval                 | [Guide](docs/try/approvals.md)  |
| [Invoices](src/modules/invoices/README.md)     | Bill finished work, record payments, print                        | [Guide](docs/try/invoices.md)   |
| [Inventory](src/modules/inventory/README.md)   | Parts, what is running low, and what was used on which job        | [Guide](docs/try/inventory.md)  |
| [Renewals](src/modules/renewals/README.md)     | Your own subscriptions and contracts, with the last day to cancel | [Guide](docs/try/renewals.md)   |

A Today page is always there, and so is a history of who changed what. For customer, job and contract details edited since 0.1.1, you can read both the old and new values. Older entries may be shorter. Customers and jobs come with the modules that use them. There are three roles: owner, office manager and field worker. Field workers see their work without your prices.

## Run it for your company

You need [Node.js](https://nodejs.org/) 24.12 or newer, and git to fetch the code. The first start downloads a few packages.

```sh
git clone https://github.com/evlamo/efficiency-ops-open.git
cd efficiency-ops-open
npm start
```

It prints an address and a setup code. Open the address, type the code, and choose your modules. All your data is in the `data` folder. To copy it, use `npm run backup`: while the program runs, the newest changes are in extra files next to the main one.

[Running it for your own company](docs/self-hosting.md) covers letting others in, backups, new versions and what protects your data. Setting it up for a whole team needs someone who is comfortable running a server.

To run the demo on your own computer instead:

```sh
npm ci
npm run demo
```

Then open http://localhost:4360.

## Make it yours

The look is bare on purpose. Set a name, a logo and a color in Settings, and they appear on the menu, the sign-in page and printed invoices. No code needed. See [Making it look like your company](docs/branding.md).

A module is one folder, plus a guide and a line in one test. [Adding a module](docs/adding-a-module.md) shows how to build your own.

## Please know

- **No real company has used this yet.** Try it next to what you use now before you rely on it.
- **No security professional has reviewed it.** Keep it on a private network or VPN rather than the open internet.
- It sends no email. You print an invoice or save it as a PDF, and send it yourself.
- It does not do payroll, tax filing, card payments or bookkeeping.
- One currency at a time. Changing it in Settings changes the sign, not the number. Check the amounts shown before you confirm, especially work you have not billed. Sent quotes and invoices keep their currency.
- Backups are not automatic. [Set one up](docs/self-hosting.md#backups).
- It is tested in Chromium on a Mac. Safari, Firefox, Windows, Linux and real phones have not been tried.

## Others to look at

These are open source too, and may suit you better. Checked on December 30, 2026.

- [Crewtavo](https://github.com/jviars/crewtavo) and [OpenFieldService](https://github.com/clawnify/OpenFieldService) are made for field service. Crewtavo also has a customer portal and a crew app. OpenFieldService also keeps the service history of equipment.
- [ERPNext](https://github.com/frappe/erpnext), [Dolibarr](https://github.com/Dolibarr/dolibarr) and [Odoo](https://github.com/odoo/odoo) cover far more of a company, such as purchasing and projects. Their code has been on GitHub since 2011, 2011 and 2014.

## More

- [What it is and what it must do](docs/spec.md)
- [How it is built](docs/plan.md)
- [What changed](CHANGELOG.md)
- [How to help](CONTRIBUTING.md)
- [Reporting a security problem](SECURITY.md)

## License

[MIT](LICENSE). Copyright (c) 2026 Evan LaMontagne. You may use it, change it, put your own brand on it and charge for your work, as long as the license text stays with it. [Software it includes](THIRD_PARTY.md) has its own licenses.
