# Expenses

Expenses with receipts, approved, reimbursed and billed.

## What it does

- Anyone can submit an expense: what it was for, the date, the amount, a photo of the receipt, and whether they paid with their own money or the company's.
- An expense up to the limit in the settings is approved right away. Above it, someone else has to approve.
- The office sees what is owed to each person and marks it as reimbursed.
- An expense on a job can be charged to that job's customer. The customer always comes from the job.

## What it replaces

The envelope of receipts, the spreadsheet of who is owed what, and the expense that no one remembered to bill.

## Rules worth knowing

- **No one approves or reimburses their own expense,** not even the owner, while anyone else in the office could. Someone who runs the office alone may do both, and the history then says that no one else could.
- **An expense is billed once.** While an invoice holds it, it is not offered again, and it cannot be canceled or moved to another job.
- **On a fixed price job only the office can charge an expense to the customer,** and it is then added to the fixed price. The form asks only when the expense can be billed.
- **A yes is for the job and the customer on the page.** If either changes while an expense waits, the request shows the new ones and has to be looked at again. After it is approved, the office can still correct the job and who pays, and the history says so.
- **Field workers see only their own expenses.** Job pages and Today show them no amounts.
- **What was bought and what it cost cannot be edited.** Cancel the expense and submit a new one, so the history stays honest.

## With other modules

| Module    | On                                                                         | Off                                                                                                                                        |
| --------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Approvals | Expenses above the limit are decided there                                 | An owner or office manager decides on the expense page. An expense submitted while it was off is still decided there after it is turned on |
| Invoices  | Approved expenses marked for the customer are offered for the next invoice | Nothing is billed. An expense that is already on an invoice stays locked                                                                   |

## What it does not do

It does not move money, read receipts, connect to bank cards, or keep mileage, categories or budgets. It adds no markup: the customer is billed the amount on the receipt. No one can submit an expense for someone else.

## Photos

PNG, JPEG or WebP, up to about 200 KB. They are kept in their own table, `photos`, because loading every photo to show a list of expenses is slow. Only the page of a single expense sends its photo.

No real company has used this module yet.
