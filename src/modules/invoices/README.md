# Invoices

Bill finished work once, and see who still owes you.

## What it does

- Pick a customer and see all their work that is ready to bill, from every module that is on. Check what to bill, and it becomes a draft.
- On a draft you can change lines, add lines by hand, set the days to pay and write a message.
- When you mark it as sent, it gets the next number and is locked. You print it or save it as a PDF.
- Record payments, full or partial. The page shows the balance due.
- Late invoices are on Today. Invoices and payments can be saved as CSV.

## What it replaces

Copying hours and parts into a document, a spreadsheet of who has paid, and work that no one remembered to bill.

## Rules worth knowing

- **Work is billed once.** From the moment a draft holds it, no other invoice can take it. Deleting the draft, taking the work off, or voiding the invoice makes it ready to bill again.
- **A sent invoice never changes.** It keeps the customer's name and address, your company's name, address, phone, email and currency, the tax and the payment instructions as they were that day. Only your logo is always the current one. To correct one, void it and make a new one. The voided one stays, with its number.
- **Only sent invoices get a number,** so a deleted draft leaves no gap.
- **A quote is billed whole,** at the tax rate the customer accepted. An invoice has one tax rate, so work taxed at another rate goes on an invoice of its own.
- **Payments are never edited or removed.** Undoing one adds a second entry with the opposite amount and the reason. A payment cannot be more than what is owed, dated before the invoice, or dated in the future.
- **It is sent with the total on the page.** If the tax rate or the draft changed since, nothing is sent and the page shows the new total.
- **The same payment is not recorded twice.** If someone else added one while your page was open, you see theirs first. A second real payment of the same amount can still be recorded.
- **An invoice with payments cannot be voided.** Undo the payments first.
- **Field workers do not see invoices.**

## With other modules

| Module           | On                                                     | Off                          |
| ---------------- | ------------------------------------------------------ | ---------------------------- |
| Pipeline         | Offers won deals with a fixed price                    | Its deals are not offered    |
| Time and billing | Offers approved hours that are charged to the customer | Its hours are not offered    |
| Expenses         | Offers approved expenses charged to the customer       | Its expenses are not offered |
| Inventory        | Offers parts used on a job                             | Its parts are not offered    |

On a job with a fixed price, the price covers the hours, and it covers the parts unless the office chose to charge for them. Charged parts and charged expenses are offered on top of the price. If the job has no quote, type the agreed price on the invoice yourself. Lines that are already on an invoice stay there when their module is turned off. With all four off, you type the lines by hand.

A job added by hand with a fixed price has no quote to offer. Once it is done, Today asks the office to bill it until an invoice started from that job holds a price typed by hand. An empty draft does not count, and neither does a voided invoice or one with only charged extras. Time and billing goes by the same rule.

## What it does not do

It sends no email or reminders, takes no card payments and does not connect to a bank or to bookkeeping software. It has no repeating invoices, credit notes, deposits or late fees, and it works in one currency at a time. If you change the currency in Settings, sent invoices keep theirs, and Today shows what is owed in each.

Settings asks before relabeling amounts, including unbilled hours, expenses, parts and drafts. There is no conversion: $50.00 becomes €50.00. Check the counts and example before you agree. To bill an agreed price, switch back to the currency on the quote. To agree a new price instead, delete any draft holding the deal, reopen the deal and send a revised quote.

No real company has used this module yet.
