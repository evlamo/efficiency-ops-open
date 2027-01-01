# Changelog

## 0.1.1, December 31, 2026

These fixes address faults in 0.1.0. The update cannot recover missing details or correct amounts already entered. Check older records before you bill.

Wrong amounts and dates

- A dollar expense could be saved as euros if another tab changed Settings. A money save without the right currency now stops. Check what you typed under the new sign before saving again. A page of your own server that was open during the update cannot save money. It says so: copy what you typed, then reload it. If a save from that page went through just before the update and only its answer got lost, pressing again does not save it twice. Reload to see what is there.
- A change to the hourly rate could change what the hours page said about a sent invoice. Billed hours now show the actual invoice line. If there was no rate at approval, the hours keep the rate they were billed at, so billing them again after a void gives the same amount, also when you changed the line to a flat price. Hours that 0.1.0 put on an invoice without a rate still use the rate in Settings if you free and bill them again, so check that price first. Settings counts these entries before a currency change and explains which currency applies if you bill them again.
- Picking work for a draft now checks the price shown before tax. Editing a sent quote warns when the revision will use a different currency.

- "12,50" was saved as 1,250.00. A comma now only counts between thousands, as in 1,250.50. Anything else is refused with "Use a point, like 12.50". This goes for money, hours, quantities and percents.
- Typing 12 in front of 0.00 could make 120.00. The first digit replaces a zero the page supplied, even after clearing or saving a form or moving the cursor. A zero you are typing stays until you leave the field.
- A date typed as 12 30 26 was saved as the year 0026. A year before 2000 is now refused, with a guess at the year that was meant. A date far from today, such as a receipt from over a year ago, is asked about once and then saved.
- An invoice line from another year than the invoice shows its year.

Sent invoices and quotes

- They keep your company's name, address, phone, email and currency as they were on the day you sent them. Before, they changed along with Settings. Only the logo is always the current one.
- A sent quote used to change when you renamed a deal or edited a customer. It now keeps its own title, customer name, contact and address until you revise it.
- Mark as sent could use different details from the ones on screen. If a draft or its printed details change, review it again before marking it as sent.
- A change of currency could put an agreed price on an invoice in the wrong currency. Switch back to the quote currency to bill it. Requests and orders keep their currency. Billed hours show the currency of the invoice.
- Settings now asks before changing the currency of existing amounts, including drafts, unbilled work and approved hours you already billed. It shows counts and an example. It does not convert amounts. History records the change.
- Draft invoices explain when an agreed price prevents sending. A draft quote shows both tax rates if Settings has changed since you saved it.
- When you update, missing details come from Settings, the deal and the customer on that day, once, with a line in History. They may differ from the originals.

Lost work and double work

- Back keeps unfinished forms in this tab. Only the same person can return to an unanswered save. Closing or reloading the tab or pressing Sign out forgets it. Passwords and sign-in links are never kept in drafts.
- Fields lock while saving. If no answer comes, try the same save again. A correction checks the first save before sending anything new. A late answer can still reach you on another page. Clear starts a separate entry. It does not undo the first one.
- An open page reads again about once a minute, but not while someone is typing. If it cannot, it says so and from when the page is. This does not keep anyone signed in: a screen left alone is still signed out after 12 hours.

Smaller

- History in 0.1.0 could say only that details changed. New edits to customers, jobs and contracts show the full old and new values. Older entries stay as they were. You can go back to the first line.
- Turning off someone's access ends their sessions and sign-in links for good. Before, they worked again when the access came back.
- A failed backup could leave a broken copy. The program now removes partial copies. It says when the disk is full, or suggests checking the space if it cannot tell.
- The demo says what it is and where the code is. An installation of your own does not show this.
- Several sentences in the documents promised more than was true. They are corrected.
- In the demo, a form opened right after changing "View as" could show what the person before had typed. It now starts empty.

New fields were added. The server copies your data file before it adds them. The demo in the browser starts over once and says so.

## 0.1.0, December 30, 2026

The first version.

- Eight modules that can each be turned on or off: Pipeline, Scheduling, Time and billing, Expenses, Approvals, Invoices, Inventory and Renewals.
- Always there: Today, customers, jobs, history, settings, and a page that adds up what you pay for software now.
- A demo that runs in the browser with a made-up company.
- A server for your own company: setup code, sign-in links, three roles, backup and restore, and several companies on one server.
- Two people can work at once. Version checks catch edits to the same record, but missed changes to other records used on a quote or invoice. See 0.1.1 above.
- A double click does one thing: when the first press saved something or brought up another button, a second one at the same place within 0.7 seconds does not count.
- Signed out while typing: the text is back when the same person signs in again on that page. A reload loses it.
- Your own name, logo and color without changing code.
- A short guide to try each module.

No real company has used it yet. Later versions may change how things work, but a new version adds to your data file without losing what is in it, after making a copy.
