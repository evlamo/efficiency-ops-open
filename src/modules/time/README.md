# Time and billing

People log hours on jobs. Someone else in the office approves them. Approved hours are then offered to the next invoice for that customer, once.

## What to know

- **Quarter hours only.** 7.5 is fine, 7.6 is not. One person cannot have more than 24 hours on a day.
- **No one approves their own hours**, or hours they entered or last changed for someone else. The one exception is when no one else could: the only owner or office manager may approve them, and the history says so.
- **Approved hours are locked.** The office can reopen them with a reason, and then they wait for approval again. Hours on an invoice cannot be reopened until that invoice is voided or deleted.
- **One hourly rate**, set in Settings. It is copied onto the hours when they are approved, so a new rate only counts for later approvals. The rate that is saved is the one on the page: if it changed since, nothing is approved until you have seen the new one. Until a rate is set, hours can be approved but no invoice offers them.
- **Fixed price jobs:** hours are logged and approved the same way, but the price already covers them, so they are never billed on top. The billing of a job from a deal cannot change later.
- **Field workers** see their own hours only, and never a rate or an amount.
- An overnight visit counts on the day it started.

## With other modules

| Module     | What it adds                                     | When it is off                                                                                    |
| ---------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Scheduling | Suggests hours from your visits of that day      | No suggestions                                                                                    |
| Invoices   | Puts approved hours on an invoice and locks them | No New invoice button, but the hours can be saved as CSV. Hours already on an invoice stay locked |

Turning this module off keeps every record. The hours come back unchanged when you turn it on again.

## Not included

Timers, clock in and out, breaks, overtime, payroll, hours without a job, and different rates per person or job.

## Where things are

| File                       | What is in it                                                 |
| -------------------------- | ------------------------------------------------------------- |
| `schema.ts`                | Fields, settings and who may do what                          |
| `rules.ts`                 | Quarter hours, who may decide, the words for each state       |
| `queries.ts`, `actions.ts` | What can be read and changed                                  |
| `links.ts`                 | What it adds to Today, job pages, customer pages and invoices |
| `ui.tsx`, `ui/`            | The screens: hours, one entry, approve, to bill               |
| `sample.ts`                | The hours in the demo company                                 |
| `time.test.ts`             | A test for each rule                                          |

Steps to try it are in `docs/try/time.md`.
