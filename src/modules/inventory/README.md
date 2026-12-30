# Inventory

Always know how many of a part are left, and put used parts on the right job.

**Replaces** the clipboard in the stockroom, or a spreadsheet of parts.

## What it does

- **Parts.** Each has a count, a number to reorder at, a usual order, what you pay and what the customer pays.
- **Use parts.** Anyone can use parts on a job. All parts on the form are saved, or none. You cannot use more than there are.
- **Undo.** Field workers can undo their own use on the same day. The office can undo any use, unless it is on an invoice.
- **Count.** The office enters what is really on the shelf, with a reason. If someone used a part while the page was open, it asks to check again.
- **Reorder.** One open order for each part. When it arrives, enter how many arrived, and the count goes up.
- **Today** lists parts at or below the number to reorder at. A part that is on order is left out.

## How the count works

The count is not saved anywhere. It is the sum of everything that happened to the part: counted, used and received. A use that was undone no longer counts. So the count and its history always agree.

## Who sees what

|                                           | Owner and office manager | Field worker |
| ----------------------------------------- | ------------------------ | ------------ |
| Counts, and what was used on which job    | yes                      | yes          |
| Use parts                                 | yes                      | yes          |
| Costs, prices and orders                  | yes                      | no           |
| Add and edit parts, count, order, receive | yes                      | no           |

The reason for undoing or counting shows in the history that field workers can read, so do not put a price in it.

## With other modules

- **Approvals on:** every order waits for approval.
- **Approvals off:** an order is marked as ordered right away, and its history says no approval was needed. An order that was already waiting stays that way until you cancel it or turn Approvals on.
- **Invoices:** used parts are offered on the customer's next invoice, at the price on the day they were used. Work on an invoice cannot be offered again or changed. On a fixed price job the price covers the parts. The office can still charge a part, and it is then billed on top. When you change the billing of a job, parts that were charged stay charged, and parts the fixed price covered are billed again.

## What it does not do

- Keep separate counts for vans or shops, or track serial numbers, barcodes or batches.
- Keep supplier details or send orders. You place the order yourself.
- Work out the value of your stock for the books.
- Take one order in several deliveries. An order closes when it is received. If some are missing, reorder the rest.
- Undo a receipt. If the number was wrong, use Count.
- Count more than 100,000 of one part, or use more than 30 different parts at once.
