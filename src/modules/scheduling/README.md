# Scheduling

Who works where, and when.

**Replaces** the whiteboard in the office, or a shared calendar.

## What it does

- **Book a visit.** The office puts one person on one job for a time. If that person is busy, it is refused, and the message names the other visit.
- **Move or cancel.** A visit can go to another time or person. Canceling needs a reason and frees the time. The visit stays in the history.
- **Not scheduled yet.** Every open job that has no booked or finished visit.
- **My day.** Field workers see their own visits with the address, phone number and notes, and mark them as finished.
- **Today** lists the jobs that are not scheduled yet for the office. It also warns about booked visits whose job is no longer open or whose person no longer has access.

## How time works

- Visits may touch end to end. One that ends at 3:00 PM and one that starts at 3:00 PM do not clash.
- If a visit ends earlier than it starts, it ends the next day. 10:00 PM to 2:00 AM is an overnight visit. It belongs to the day it starts on.
- A visit can be at most 16 hours.
- All times are in the company's time zone. Clashes and hours use real time, even on the nights the clocks change.
- In spring one hour does not exist. A visit cannot start or end in it.
- In fall one hour happens twice. A time in that hour means the first one, and the form says so when you pick one.
- A finished visit keeps its time. Only a canceled visit frees it.
- If you change the company's time zone, saved visits keep their clock times. Two of them could then clash on a night the clocks change. Nothing checks for that.

## Who sees what

|                               | Owner and office manager | Field worker   |
| ----------------------------- | ------------------------ | -------------- |
| Visits                        | everyone's               | only their own |
| Book, move, cancel and reopen | yes                      | no             |
| Mark a visit as finished      | yes                      | only their own |
| Customer notes, prices        | not shown here           | not shown here |

The history of a job lists its visits with names and reasons, and field workers can read it.

## With other modules

- **Pipeline on:** a won deal becomes a job, and the job shows up under Not scheduled yet.
- **Time and billing on:** it can suggest hours from the visits of that day, and your finished visits offer "Log hours".
- **Everything else off:** add jobs by hand. Nothing else changes.
- **This module off:** jobs keep working. Visits are kept and come back when you turn it on.

## What it does not do

- Book a crew at once. One visit is one person.
- Repeat visits, plan travel time, show a map or keep track of days off.
- Text customers or send visits to a calendar app.
- Change the job of a visit. Cancel it and book a new one.
