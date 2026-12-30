# Efficiency Ops: what it is and what it must do

## In one sentence
A small set of business tools for a local service company (electricians, plumbers, cleaners, installers) where you switch on only the parts you need, and the parts you switch on work together.

## Who it is for
1. **The owner of a service company with 3 to 30 people** who pays for several separate tools and retypes the same job into each one.
2. **A developer or consultant** who wants a small, readable starting point for that owner, instead of configuring a very large system.

It is not for: shops that sell mostly online, companies that need payroll or tax filing, or anyone who already runs Odoo, ERPNext or Dolibarr happily. Those are far bigger and mature.

## The two ways to use it
- **Demo.** Open a link. No account, no server. A made-up company, Marlpit Electric & Air, is already set up. The rules are the real ones. Changes stay in that browser. A reset button puts everything back. A bar at the top is always there with the three things worth trying: switch role, switch modules, reset.
- **Your own server.** One command starts it, all data sits in one file, everyone signs in with their own password. It needs someone comfortable with a server for the first setup, and the docs say so.

## What "clean" means here
- One obvious main action per screen, plain labels, the same patterns in every module.
- Every module has the same folder shape. One way to do each thing.
- Nothing unused is carried. Fewer features done properly beats more.
- `npm run check` runs format, lint, types, both builds and every test with no warnings.

## People and roles
| Role | Sees and does |
|---|---|
| Owner | Everything, including settings, turning modules on and off, and people |
| Office manager | Customers, deals, invoices, approvals up to a limit the owner sets. Cannot change modules, people or company settings |
| Field worker | Their own requests, jobs without prices, and the field parts of the other modules. No deals, no invoices |

Roles are fixed in this version. Every rule is checked where the change happens, not only hidden on screen.

## Always there (not a module)
- **Today.** A list of things that need this person, then one short block per module that is on. Every number is counted from real records.
- **Customers.** Name, contact, address, notes, and everything linked to them.
- **Jobs.** The thread that ties modules together. A job page shows the panels of whichever modules are on.
- **History.** Who changed what and when. Nobody can edit it.
- **Settings.** Company name, logo, color, address, time zone, currency. Modules on or off. People. Each module's own settings.
- **What you pay now.** Tick the kinds of paid tool you use, type what you pay, see a year added up next to the hosting and upkeep this would cost you, and whether this replaces that kind of tool fully, partly or not at all. No rival prices are printed.

Customers and Jobs appear in the menu only when a module that uses them is on.

## The eight modules
| Module | What each screen does |
|---|---|
| **Pipeline** | Board of deals by stage (New, Quoted, Won, Lost). Deal page: customer, quote lines, discount, notes, mark as sent, won or lost, and what happened next |
| **Scheduling** | Week view by person. Jobs waiting for a date. Add, move or cancel a visit. "My day" for a field worker |
| **Time and billing** | Log hours against a job, week view, approve a week, see hours not yet billed |
| **Expenses** | Submit a cost with a receipt photo, see its state, mark as paid back |
| **Approvals** | Requests waiting for you, requests you made, ask for something yourself, decide with a reason |
| **Invoices** | List by state. An invoice page that looks like the paper it prints. Send, record payments, void |
| **Inventory** | Parts and counts, use parts on a job, low stock list, reorder and receive |
| **Renewals** | Software and contracts with yearly cost and a cancel-by date, keep or cancel |

## User stories and how each is checked
Foundation, Pipeline, Approvals and Invoices are built first. The rest follow the same contract.

**Trying it**
1. A visitor opens the demo and sees a working company with no sign-up. *Pass: first load shows the Today page with real counts, no network calls after the page files.*
2. A visitor who does not know where to start is walked through one job, from quote to paid, and through turning a module off and on. *Pass: the guide on Today links to the exact records and ticks each step only when the data shows it was done.*
3. A visitor switches between owner, office manager and field worker. *Pass: menu, Today and reachable pages change, and the same action refused in the logic.*
4. Reset puts everything back. *Pass: after changes and a reset, the numbers match a fresh visit.*
5. Dates sit around today, whenever the visit is. *Pass: built on each of the seven weekdays, no action is in the future and no office work falls on a weekend; an untouched demo from yesterday rebuilds itself; a changed one older than a week offers to start again.*

**Modules**
6. The owner turns a module off. *Pass: its menu entry, Today block, job panel, pages, links and server routes are all gone at once; nothing breaks in the others; no data is deleted; turning it on brings it back.*
7. Any combination works. *Pass: every on or off combination of the built modules loads every query without an error.*
8. A developer adds a module by adding one folder. *Pass: following the guide adds a tiny module with no edit elsewhere.*

**Pipeline**
9. Add a deal, write a quote, mark it sent. *Pass: totals are exact to the cent; a quote with no lines cannot be sent.*
10. A discount over the limit needs someone else's yes. *Pass: Approvals on, the quote cannot be sent or won until approved, and changing the quote afterwards asks again. Approvals off, only an owner can send a discount over the limit.*
11. Mark a deal won. *Pass: a job is made; with Invoices on, a draft invoice with the same lines can be made once, not twice; with Invoices off, no such button.*
12. A won or lost deal is closed. *Pass: it cannot be edited; reopening needs a reason, goes in the history, and is refused while any live invoice contains it.*

**Approvals**
13. Ask for something and see where it stands. *Pass: the person asked sees it on Today and in the menu count.*
14. Nobody decides their own request. *Pass: refused in the logic, and the screen says who can decide.*
15. A manager decides up to the owner's limit, the owner above it. *Pass: a manager is refused above the limit. If the only owner is the one asking, a manager may decide it, so nothing is stuck for good.*
16. Saying no needs a reason. *Pass: an empty reason is refused; the requester sees the reason.*
17. If the module a request came from is off, the request waits. *Pass: it cannot be decided, and says which module to turn on. When Approvals comes back on, requests that no longer matter are withdrawn.*

**Invoices**
18. Make a draft from a customer, a job or a won deal. *Pass: with a module on that has unbilled work, those lines can be added; the same work can never sit on two live invoices.*
19. Send it. *Pass: it gets the next number, with no gaps, and its lines, customer details and tax are frozen.*
20. Record payments. *Pass: part payments work; paying more than is owed is refused; the balance is never stored separately from the payments.*
21. A mistake is corrected in the open. *Pass: a payment is undone with a reason and both entries stay; a sent invoice is voided with a reason, never edited or deleted, and only once no payment stands on it; its work becomes billable again.*
22. Print it, or save it as a PDF. *Pass: one clean page with company name, logo and color, and no menus.*

**Scheduling**
32. Book a visit for a person on a job. *Pass: a second visit that overlaps for the same person is refused and names the clash; back to back is fine.*
33. See which jobs have no date yet. *Pass: a job made by winning a deal is in that list until it has a visit.*
34. A field worker sees their own day. *Pass: only their visits, with address, without prices.*

**Time and billing**
35. Log hours on a job in quarter hours. *Pass: today's visits are offered as a starting point when Scheduling is on.*
36. Someone else approves the hours. *Pass: nobody approves their own; approved hours cannot be edited.*
37. Hours reach an invoice once. *Pass: the same entry on a second live invoice is refused.*

**Expenses**
38. Submit a cost with a photo. *Pass: over the limit it asks for approval; under it, it goes through.*
39. Bill an approved cost to the customer. *Pass: only approved, billable costs are offered to an invoice, once.*

**Inventory**
40. Use parts on a job. *Pass: stock drops at once; using more than there is is refused.*
41. Low stock is noticed. *Pass: it shows on Today; a reorder asks for approval; receiving it raises the count.*

**Renewals**
42. A renewal is seen before the cancel-by date. *Pass: it shows on Today with the yearly cost and the last day to cancel.*
43. Keep or cancel. *Pass: keeping moves it to the next term; both are in the history.*

**Running your own**
23. First start asks for the company and the owner's login. *Pass: a one-time code printed on the server is needed, so a stranger on the network cannot claim it.*
24. The owner adds people by giving them a link. *Pass: the link works once and expires.*
25. Guessing passwords is slowed down. *Pass: each wrong try makes the next wait longer; a stranger elsewhere cannot lock the owner out.*
26. Two companies in one file never see each other. *Pass: every query and action is tried with the other company's ids. A second company is added with a command.*
27. Back up and restore. *Pass: a backup taken while running opens as a working copy.*
28. Update to a newer version. *Pass: new fields are added after an automatic backup; anything it cannot safely change stops the start with a clear message.*

**Look and feel**
29. Works on a phone, in light and dark, and with a keyboard. *Pass: no sideways scroll at 375 px, no automatic accessibility failures, main path done with the keyboard only.*
30. Name, logo and color change everywhere, printed invoice included. *Pass: checked on screen and on the printed page; text on the chosen color stays readable.*
31. Loading, empty and error states are designed. *Pass: each list shows a helpful first step when empty; a lost server says so and keeps what was typed.*

**Taking your data out**
44. Deals, invoices and payments can be saved as CSV files. *Pass: they open in a spreadsheet and cannot run a formula.*

## How the four long paths behave when a part is off
| Path | If one part is off |
|---|---|
| Deal, job, hours, invoice | Job is always there. No Scheduling: hours go straight on the job. No Time: invoice uses the quote. No Pipeline: start from a job |
| Expense, approval, invoice | No Approvals: a manager who did not submit it approves on the expense itself. No Invoices: it is marked billable and stays in the list |
| Parts, low stock, reorder | No Approvals: the reorder is placed directly by someone allowed to |
| Renewal, reminder, keep or cancel | No other module needed |

## Out of scope
Card payments, bank links, payroll, tax filing, sending email or texts, phone apps, AI features, custom roles, more than one currency per company, more than one tax per invoice, credit notes and refunds, importing from other tools, a direct link to accounting software (the CSV files are the hand-over), calendar feeds, search across everything.

## Honest limits to state in the docs
No real company has used it yet. The security has not been audited by a professional. "Send" marks an invoice as sent; the person prints or saves it and sends it themselves.
