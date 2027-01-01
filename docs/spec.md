# Efficiency Ops: what it is and what it must do

## In one sentence

A small set of business tools for a local service company (electricians, plumbers, cleaners, installers) where you switch on only the parts you need, and the parts you switch on work together.

## Who it is for

1. **The owner of a service company with 3 to 30 people** who pays for several separate tools and retypes the same job into each one.
2. **A developer or consultant** who wants a small, readable starting point for that owner, instead of configuring a very large system.

It is not for: shops that sell mostly online, companies that need payroll or tax filing, or anyone who already runs Odoo, ERPNext or Dolibarr happily. Those cover far more, and have been around for much longer.

## The two ways to use it

- **Demo.** Open a link. No account, no server. A made-up company, Marlpit Electric & Air, is already set up. The rules are the real ones. Changes stay in that browser. A reset button puts everything back. A bar at the top always says what this is and where to get it, and has the three things worth trying: view as someone else, choose modules, reset. A company's own install has none of this.
- **Your own server.** One command starts it, all data sits in one file, everyone signs in with their own password. It needs someone comfortable with a server for the first setup, and the docs say so.

## What "clean" means here

- One obvious main action per screen, plain labels, the same patterns in every module.
- Every module has the same folder shape. One way to do each thing.
- Nothing unused is carried. Fewer features done properly beats more.
- `npm run check` runs format, lint, types, both builds and every test with no warnings.

## Branding

The default look is bare on purpose: grays, one quiet accent, names in plain text, no logo of ours and no slogans. A company's brand is data, set in Settings or read from one small file at first start. It needs no rebuild and no change to the source, so a branded copy keeps taking updates. Once a brand is set, the product name appears only on the About page.

## People and roles

| Role           | Sees and does                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------- |
| Owner          | Everything, including settings, turning modules on and off, and people                                                |
| Office manager | Customers, deals, invoices, approvals up to a limit the owner sets. Cannot change modules, people or company settings |
| Field worker   | Their own requests, jobs without prices, and the field parts of the other modules. No deals, no invoices              |

Roles are fixed in this version. Every rule is checked where the change happens, not only hidden on screen.

## Always there (not a module)

- **Today.** One list, "Needs your attention": what this person should do now, from every module that is on, with what is late or went wrong first. Beside it, or below it on a phone, one block, "At a glance": the numbers of those modules, without the ones that are zero. Each line opens what it is about, and every number is counted from real records. The demo starts with "Try it: follow one job", a list of steps that check themselves off. With no module on, an owner is asked to choose some instead.
- **Customers.** Name, contact, address, notes, and everything linked to them.
- **Jobs.** The thread that ties modules together. A job page shows the panels of whichever modules are on.
- **History.** Who changed what and when. No one can edit it. On the History page, which only owners see, each line also names its record.
- **Settings.** Brand (company name, light and dark logo, accent color, browser tab title and icon), address, time zone, currency, tax. Modules on or off. People. Each module's own settings.
  - Only an owner can change currency. If there are amounts to relabel, Save shows counts and an example, even for modules that are off. Keep the old currency or confirm the change. If the amounts change before you confirm, check again. History records the change. No amounts are converted.
  - Check approved hours, billed or not, part uses, expenses, parts and their prices, draft quotes and invoices, contracts, saved rates and limits, and tool and running costs. Sent papers, agreed prices, orders and requests keep their currency. A draft quote keeps its tax rate until you edit and save it.
  - Counts are entries, not hours worked. Billed hours, hours on fixed-price jobs and hours not charged are listed separately when they have a price. Billing them later uses the new currency, not a conversion. A revision of a sent quote is a new draft at the current currency.
- **About.** What this software is, its license and the licenses of what it uses. The only page that always names the product.
- **What you pay now.** Enter what you pay per month for each type of tool, and see the yearly total next to the hosting and upkeep this would cost you, and whether this replaces that kind of tool fully, partly or not at all. Prices of other tools are not listed.

Customers and Jobs appear in the menu only when a module that uses them is on.

## The eight modules

| Module               | What each screen does                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Pipeline**         | Deals by stage (To quote, Quote sent, Won, Lost). Deal page: customer, quote lines, discount, notes, mark as sent, won or lost, and what happened next |
| **Scheduling**       | Week view by person. Jobs not scheduled yet. Add, move or cancel a visit. "My day" for a field worker                                                  |
| **Time and billing** | Log hours against a job, week view, approve a week, see hours to bill                                                                                  |
| **Expenses**         | Submit an expense with a receipt photo, see its state, mark as reimbursed                                                                              |
| **Approvals**        | Requests waiting for you, requests you made, send your own request, approve, or decline with a reason                                                  |
| **Invoices**         | List by state. An invoice page that looks like the paper it prints. Send, record payments, void                                                        |
| **Inventory**        | Parts and counts, use parts on a job, low stock list, reorder and receive                                                                              |
| **Renewals**         | Software and contracts with yearly cost and a cancel-by date, keep or cancel                                                                           |

## User stories and how each is checked

A number stays with its story, so they are not in order everywhere.

**Trying it**

1. A visitor opens the demo and sees a working company with no sign-up. _Pass: first load shows the Today page with real counts, no network calls after the page files._
2. A visitor who does not know where to start is walked through one job, from quote to payment. _Pass: the guide on Today links to the exact records and ticks each step only when the data shows it was done._
3. A visitor switches between owner, office manager and field worker. _Pass: menu, Today and reachable pages change, and the same action refused in the logic._
4. Reset puts everything back. _Pass: after changes and a reset, the numbers match a fresh visit._
5. Dates sit around today, whenever the visit is. _Pass: built on each of the seven weekdays, no action is in the future and no office work falls on a weekend; an untouched demo from yesterday rebuilds itself; a changed one older than a week suggests a reset._

**Modules**
6. The owner turns a module off. _Pass: its menu entry, Today block, job panel, pages, links and server routes are all gone at once; nothing breaks in the others; no data is deleted; turning it on brings it back._
7. Any combination works. _Pass: every on or off combination of the built modules loads every query without an error._
8. A developer adds a module by adding one folder. _Pass: following the guide adds a tiny module with no edit to other code. Only its guide and a line in one test are outside the folder._

**Pipeline**
9. Add a deal, write a quote, mark it sent. _Pass: totals are exact to the cent; a quote with no lines cannot be sent._
10. A discount over the limit needs approval from someone who may give it. _Pass: a manager cannot send it until approved, and changing the quote afterwards asks again. An owner can send it without asking. With Approvals off, only an owner can._
11. Mark a deal won. _Pass: a job is made; with Invoices on, a draft invoice with the same lines can be made once, not twice; with Invoices off, no such button. A deal is billed either at the quoted price or by hours and parts used, never both._
12. A won or lost deal is closed. _Pass: it cannot be edited; reopening needs a reason, goes in the history, and is refused while any live invoice contains it._

**Approvals**
13. Ask for something and see where it stands. _Pass: the person asked sees it on Today and in the menu count._
14. No one decides their own request. _Pass: refused in the logic, and the screen says who can decide._
15. A manager decides up to the owner's limit, the owner above it. _Pass: a manager is refused above the limit. If the only owner is the one asking, a manager may decide it, so nothing is stuck for good._
16. Declining needs a reason. _Pass: an empty reason is refused; the requester sees the reason._
17. If the module a request came from is off, the request waits. _Pass: it cannot be decided, and says which module to turn on. When Approvals comes back on, requests that no longer matter are withdrawn._

**Invoices**
18. Make a draft from a customer, a job or a won deal. _Pass: with a module on that has unbilled work, those lines can be added; the same work can never sit on two live invoices._
19. Send it. _Pass: it gets the next number, with no gaps, and its lines, customer details, tax, and your own name, address and currency are frozen._
20. Record payments. _Pass: part payments work; paying more than is owed is refused; the balance is never stored separately from the payments._
21. A mistake is corrected in the open. _Pass: a payment is undone with a reason and both entries stay; a sent invoice is voided with a reason, never edited or deleted, and only once no payment stands on it; its work becomes billable again._
22. Print it, or save it as a PDF. _Pass: one clean page with company name, logo and color, and no menus._

**Scheduling**
32. Book a visit for a person on a job. _Pass: a second visit that overlaps for the same person is refused and names the clash; back to back is fine._
33. See which jobs are not scheduled yet. _Pass: a job made by winning a deal is in that list until it has a visit._
34. A field worker sees their own day. _Pass: only their visits, with address, without prices._

**Time and billing**
35. Log hours on a job in quarter hours. _Pass: today's visits are offered as a starting point when Scheduling is on._
36. Someone else approves the hours. _Pass: no one approves their own; approved hours cannot be edited._
37. Hours reach an invoice once. _Pass: the same entry on a second live invoice is refused._

The hours page shows the invoice line's amount before tax and currency, even after a manual edit. It shows the rate only while the line has the same number of hours. Hours worked do not change if the invoice quantity changes.

Removing the line, deleting the draft or voiding the invoice frees the original hours. They keep the approved rate. If none was set, they use Settings until billed, then keep the rate they were billed at. Nothing done to the invoice line changes that rate: two hours billed at $95 and edited to a flat $250 are offered again at $190. Hours that version 0.1.0 billed without keeping a rate use Settings when they are freed, as they did in 0.1.0, because the line cannot tell which part of its price was theirs. To change the rate, reopen the hours. A new approval uses the rate shown then.

**Expenses**
38. Submit an expense with a photo. _Pass: over the limit it asks for approval; under it, it goes through._
39. Bill an approved expense to the customer. _Pass: only approved, billable expenses are offered to an invoice, once._

**Inventory**
40. Use parts on a job. _Pass: stock drops at once; using more than there is is refused._
41. Low stock is noticed. _Pass: it shows on Today; a reorder asks for approval; receiving it raises the count._

**Renewals**
42. A renewal is seen before the cancel-by date. _Pass: it shows on Today with the yearly cost and the last day to cancel._
43. Keep or cancel. _Pass: keeping moves it to the next term; both are in the history._

**Running your own**
23. First start asks for the company and the owner's login. _Pass: a one-time code printed on the server is needed, so a stranger on the network cannot claim it._
24. The owner adds people by giving them a link. _Pass: the link works once and expires._
25. Guessing passwords is slowed down. _Pass: each wrong try makes the next wait longer; a stranger elsewhere cannot lock the owner out._
26. Two companies in one file never see each other. _Pass: every query and action is tried with the other company's ids. A second company is added with a command._
27. Back up and restore. _Pass: a backup taken while running opens as a working copy._
28. Update to a newer version. _Pass: new fields are added after an automatic backup; anything it cannot safely change stops the start with a clear message._

**Two people, or two tabs, at once**
45. What was on an older screen never lands on a newer record. _Pass: every action that changes, decides on, bills, sends or deletes something carries what the person saw, and is refused with nothing written when that changed; a test walks over all actions._
46. A yes is for exactly what the page showed. _Pass: when the job, its customer or who pays changes, also while the module is off, the request shows the new facts and an older page cannot approve it. After such a refusal the reason stays, and a second press within one second changes nothing: tried with the mouse and with Enter on approving, sending, a payment and an older form, and on an older form in the demo._
47. The same payment is not recorded twice by accident. _Pass: when someone else was first, the save is refused and the first payment is shown, also when Enter is pressed twice; a second real one of the same amount can still be added._
48. A refusal loses no typed text and puts nothing old back. _Pass: the text stays, what is saved now is shown next to it, and pressing again saves it. Fields, and lines of a quote or a draft invoice, that the person did not touch keep what someone else saved; where lines cannot be told apart, the form says that saving replaces them all. The text also stays when another tab of the demo sends or deletes the record, or turns the module off. When the person left the page or the session ended while typing, it comes back for the same person in the same tab, and for nobody else; a reload loses it, and the browser asks first._
49. A form is saved only under the name on the screen. _Pass: after someone else signs in in the same browser, or is chosen in another tab of the demo, the save is refused and says who that is._
50. A lost answer stays with the person in this tab. _Pass: retrying the same save uses its number, even after Back or signing back in. A correction checks the first save without sending the change. A late answer says what happened. Clear starts a separate entry, not a cancellation. Reload, closing the tab or pressing Sign out ends this protection. Passwords and sign-in links are not kept._
51. Two tabs of the demo that save at the same moment both keep what they saved. _Pass: ten rounds of two saves at once, with nothing missing. In a browser that cannot let tabs take turns, a save that was written over is not called saved._

52. A demo that starts over after an update says so. _Pass: the page says what is gone, and a reload does not say it again._
53. A double click does one thing. _Pass: two real clicks at one place, or Enter twice, 80 to 400 ms apart, reimburse one person, approve the hours of one person, send a quote on a phone without winning it, and mark a job as done without opening it again. Two presses that are both meant still count: at another place, after typing, or after 0.7 seconds. While a save is under way the same button does nothing, however long that takes, and it works again after a refusal or a lost connection._

54. A money save needs the currency shown, including on lines and in module settings. _Pass: a payment uses the sent invoice's currency. If the currency changed, check the amounts under the new sign and save again. A page from before this rule is told to copy what was typed and reload. Tried with an expense in the demo and on the server, including a delayed server request, and with a rate and a draft invoice line on the server. The invoice work picker also checks the price before tax for each selection._

**Look and feel**
29. Works on a phone, in light and dark, and with a keyboard. _Pass: on the pages that the browser tests open, no sideways scroll at 320 px and no automatic accessibility failures. Not tested automatically: the main path with only the keyboard, and phone width on every page._
30. A second, very different brand reaches everything: sign-in, invite, menu, browser tab, Today, quotes, invoices, exported files, error pages. _Pass: a test applies one and opens the setup, invite and sign-in pages; any accent color stays readable in light and dark; without a logo the name is shown as text. Not tested automatically: a second brand on every screen and printed page after signing in._
31. Loading, empty and error states are designed. _Pass: each list shows a helpful first step when empty; a lost server says so and keeps what was typed._

**Taking your data out**
44. Deals, invoices and payments can be saved as CSV files. _Pass: they open in a spreadsheet and cannot run a formula._

## How the four long paths behave when a part is off

| Path                              | If one part is off                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Deal, job, hours, invoice         | Job is always there. No Scheduling: hours go straight on the job. No Time: invoice uses the quote. No Pipeline: start from a job       |
| Expense, approval, invoice        | No Approvals: a manager who did not submit it approves on the expense itself. No Invoices: it is marked billable and stays in the list |
| Parts, low stock, reorder         | No Approvals: the reorder is placed directly by someone allowed to                                                                     |
| Renewal, reminder, keep or cancel | No other module needed                                                                                                                 |

## Out of scope

Card payments, bank links, payroll, tax filing, sending email or texts, phone apps, AI features, custom roles, more than one currency at a time, more than one tax per invoice, credit notes and refunds, importing from other tools, a direct link to accounting software (the CSV files are the hand-over), calendar feeds, search across everything.

## Honest limits to state in the docs

No real company has used it yet. The security has not been audited by a professional. "Send" marks an invoice as sent; the person prints or saves it and sends it themselves.
