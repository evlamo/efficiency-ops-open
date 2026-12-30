# Efficiency Ops

Business tools for small service companies, such as electricians, plumbers, cleaners and installers. Turn on only the parts you need, and the parts you turn on work together.

> **Status: being built in public, started December 29, 2026.** There is nothing to install or try yet. This repository holds the plan, and working code will be added as it passes its tests.

## The idea

A small company often pays for several separate tools and types the same job into each one. Here, a won deal becomes a job, the hours logged on that job go onto the invoice, and nothing is typed twice.

| Module | What it will do | Status |
|---|---|---|
| Pipeline | Deals and quotes | In progress |
| Approvals | Requests that need someone's yes | In progress |
| Invoices | Send, record payments, print | In progress |
| Scheduling | Who is going where, and when | Planned |
| Time and billing | Hours on a job, and what is not billed yet | Planned |
| Expenses | Costs and receipts | Planned |
| Inventory | Parts, low stock, reorders | Planned |
| Renewals | Software and contracts, with cancel-by dates | Planned |

## Two ways to use it, once it is ready

- **Demo:** open a link and click around a made-up company. No account needed.
- **Your own server:** your data stays in one file that you control.

## The plan

- [What it is and what it must do](docs/spec.md)
- [How it is being built](docs/plan.md). The "scaffold" mentioned there is an earlier private draft that this version replaces. It is not in this repository.

## Please know

- No real company has used this yet.
- The security has not been reviewed by a professional.
- It will not handle payroll, tax filing or card payments.
- If you need a large, mature system today, look at [Odoo](https://www.odoo.com), [ERPNext](https://github.com/frappe/erpnext) or [Dolibarr](https://github.com/Dolibarr/dolibarr).

Ideas and questions are welcome in [Issues](https://github.com/evlamo/efficiency-ops-open/issues). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
