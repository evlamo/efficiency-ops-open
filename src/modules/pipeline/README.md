# Pipeline

Deals and quotes, from first call to won or lost.

## What it does

- The office adds a deal: what the customer wants, who it is assigned to, and notes.
- A quote has lines with a quantity, a price and a checkbox for tax, one discount for the whole quote, and how it is billed: fixed price, or time and materials.
- Marking a quote as sent gives it a number and a date until which it is valid. You print it or save it as a PDF.
- Marking a deal as won makes a job for that customer.
- Today tells the person assigned to a deal when a quote is about to expire, and when a discount was approved or declined.

## What it replaces

The spreadsheet of leads, quotes copied from the last one, and typing the job in again after the customer says yes.

## Rules worth knowing

- **Field workers do not see deals.** A deal can only be assigned to someone who can open deals. When that person leaves or changes role, everyone in the office sees the open deal on Today until it has someone new.
- **A big discount needs approval.** The limit is 10% until you change it in the settings. An owner can send any discount without asking.
- **A sent quote keeps its title and customer details.** It also keeps the company name, address, phone, email, currency, tax name and terms. The logo is current. Edit the quote and mark it as sent again to use new details. When you update from 0.1.0, missing details come from the records on the day of the update.
- **A changed quote starts over.** It has to be sent again, and an earlier decision about its discount no longer counts. The same goes for a deal that moves to another customer.
- **The customer is fixed once the quote is sent.** Change the quote first to move the deal to another customer. Once a deal has a job, neither its customer nor its billing can change.
- **The tax rate stays as quoted,** even if the company's rate changes later. Saving the quote again uses the new rate.
- **Reopening a won deal cancels its job.** Winning it again opens the same job. A deal that is on an invoice cannot be reopened.
- **The notes on a deal stay on the deal.** They are not copied to the job, because the crew can read jobs.

## With other modules

| Module    | On                                                                            | Off                                                                                                       |
| --------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Approvals | An office manager asks there for a discount above the limit                   | Only an owner can send a quote with a discount above the limit, unless that discount was already approved |
| Invoices  | A won deal with a fixed price is ready to bill, whole and at the quoted price | Nothing is billed. A deal that is already on an invoice still cannot be reopened                          |

Jobs and customers are always there, so a job made from a deal stays when Pipeline is turned off. Its fixed price is not offered for an invoice until Pipeline is on again.

## What it does not do

It sends no email, and customers cannot accept a quote online: you mark the deal as won yourself. It keeps one quote per deal, without older versions or options to choose from. It has no price list, no chance of winning and no forecast, and it cannot bill a deposit or part of a quote.

No real company has used this module yet.
