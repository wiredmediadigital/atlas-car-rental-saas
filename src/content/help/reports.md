---
title: Reports
group: Finance
summary: Seven views of the same records, with the period, the currency and the comparison under your control.
permission: reports.view
---

> **In short** — the period controls the flow figures: cash received, costs,
> hires. It does not control the position figures — what customers owe, what
> deposits are held, what principal remains — which are always as at now and
> say so. Nothing is ever converted between currencies.

![The business section of the reporting workspace](/help/reports-01-business.jpg)

Reports is one workspace with seven sections rather than seven products. The
section, the period, the currency and the comparison all live in the address
bar, so a view you have set up is something you can send to somebody.

### Two words this product will not use loosely

**Profit.** Nothing here computes one. There is no depreciation model, no
allocation of overhead onto a vehicle and no accounting period. What exists is
an **operating result** — rental cash received less recorded operating cost — and,
per vehicle, an **operating contribution**. Both are named that way everywhere
they appear.

**Total.** There is no exchange rate anywhere in {{productName}}, so two
currencies never make one number. A report either speaks in one currency or it
names the currencies it found and tells you which one the figures are in.

### Choosing a period

This month, last month, the last thirty days, this quarter, last quarter, this
year, or a custom range. A custom range can cover at most 1830 days; a longer
one is shortened and the page says where the figures now end.

**Compare** puts the previous equivalent period beside the current one.

## Read the business section

<!-- permission: reports.view -->

Four figures at the top: rental cash received, operating cost, operating result
and financing cash paid. Below them, money in and out for the period — charges
received, refunds paid, deposits taken, deposits returned, financing interest
and fees, financing principal repaid.

**Cash received is cash, never charges raised.** It is the rental payments that
arrived in the period, net of refunds. What customers have been charged and not
yet paid is a position, not a flow, and it is reported below as one.

The chart draws only the parts of the period that have begun. A month still
running stops at today rather than drawing the rest of it flat on the
baseline, which would read as days of no business rather than as days that have
not happened.

**Where things stand** is the panel that does not move with the period: owed by
customers, deposits held, remaining principal, overdue to lenders. Those are
balances as at this moment, and the panel is labelled so.

## Read the fleet section

<!-- permission: reports.view -->

Fleet utilisation, hires started, fleet cash received and operating
contribution, then a table of every vehicle rankable by cash received,
contribution, utilisation, idleness, direct cost or hires started. Financial
rankings only ever compare vehicles inside one currency.

**Fleet cash received is a subset of the cash on the Business section**, and
the two are meant to differ. A vehicle can only be credited with money that
arrived on one of its contracts. Money taken onto, or refunded from, a
customer's account belongs to no contract and so to no car: it is in the
Business figure and not in this one. The difference between the two is exactly
that, and neither is wrong.

**The by-class table counts hires twice over, on purpose.** *Hires started*
counts hires that began inside the period and adds up to the tile above the
table. *Hires completed* counts hires that finished inside it. They are
different populations and a month will usually report different numbers for
them. Vehicles with no class are a row of their own, and retired vehicles stay
in, so the classes always add up to the fleet.

Utilisation is vehicle-days committed to hires against vehicle-days available.
It is calendar availability: maintenance downtime is not kept historically, so
it is not subtracted. A car that spent a month in the workshop reads as idle
rather than as unavailable, and that is the honest limit of what was recorded.

The compliance card counts documents expired and expiring. A vehicle whose
insurance date nobody typed in is counted separately as a gap in the records,
not as a breach — folding the two together would turn a filing habit into an
alarm.

## Read the rentals section

<!-- permission: reports.view -->

Hires started and completed, average hire length and average hire value, then a
lifecycle panel: bookings created, bookings confirmed, vehicles collected,
vehicles returned, returned late, cancellations, the cancellation rate and
extensions recorded. Each of those is counted on its own business date rather
than all of them on the contract's start.

**The cancellation rate is not the two figures above it divided.** Its
denominator is a headcount of the *distinct* bookings that were either
confirmed in the period or cancelled in it, so a booking confirmed and then
cancelled inside the same period counts once rather than twice. Abandoned
drafts are not bookings and are excluded entirely.

Two panels sit beside it. **Right now** holds the two figures that really are
current — vehicles out with customers, and reservations committed — and is not
filtered by the selected dates. **Over the selected period** holds the three
that are measured inside them: the average time out, the contracted value
completed and the rental cash received.

## Read the customers section

<!-- permission: reports.view -->

How many customers rented in the period, how many were first-time and how many
returning, and the repeat rate. Rental cash is attributed to the customer who
paid it. Outstanding balances, again, are as at now.

## Read the costs section

<!-- permission: reports.view -->

The same ledger the Expenses page shows, broken down by category, by supplier
or by what each cost belongs to. Voided costs are absent, and costs attached to
a financing agreement are excluded so the same money is not counted twice.

## Read the financing section

<!-- permission: reports.view -->

Active agreements, paid to lenders, cost of borrowing and remaining principal,
then the same figures by agreement. Vehicles that have left the fleet are
included: a debt does not stop existing because the car was retired.

Where a payment was recorded without stating how much of it was interest, the
cost of borrowing is marked as a floor rather than printed as a settled number.

## Read the tracking section

<!-- permission: reports.view -->

How much of the fleet carries a tracker, how fresh the positions are, and how
the devices and connections are doing.

Every figure here is a snapshot taken when the page loaded. Positions refresh
only while somebody has the tracking workspace open, and nothing is collected
overnight — so there is no uptime, no average position age for a month, and no
count of what went quiet last night. None of it was ever recorded.

## Take a section out as a spreadsheet

<!-- permission: reports.view -->

**Export** produces a file of the section on screen, for the period and
currency on screen. Business, Fleet, Costs, Customers and Financing export;
Rentals and Tracking do not.

## If it goes wrong

**A section says nothing was recorded and I know there was.** Check the
currency selector first. A period containing more than one currency shows the
figures for one of them, and the notice above says which.

**A figure did not move when I changed the period.** It is a position figure.
Owed by customers, deposits held, remaining principal, overdue to lenders and
the "right now" panels are all as at this moment by design.

**The range was shortened.** A report covers at most 1830 days at once, and the
notice names the date the figures now end on.

**Utilisation looks low for a fleet that was busy.** Vehicles off the road are
still counted as available, because maintenance downtime is not kept
historically. There is no record to subtract.

**The section failed to load.** A read that failed is not a read that found
nothing, and the page says so rather than reporting zero. Retry it from the
message.

**Cash received here disagrees with the dashboard tile.** Check that both are
on the same period and the same currency. Beyond that the definition is
identical: money received against hires, refunds subtracted, voided entries
ignored.

**Fleet cash received disagrees with the Business section.** That is expected,
and the gap has one cause: money taken onto or refunded from a customer's
account is not on any contract, so no vehicle can be credited with it. The
Business section counts all rental cash; the Fleet section counts the part a
car earned. Neither figure is wrong and neither should be changed to match the
other.

**The by-class hires do not match the tile above the table.** They are not
supposed to unless you are reading the right column. The tile counts hires
*started*; the table shows started and completed side by side.

## Where to go next

- [Overview](/help/overview) — the short version, for today.
- [Expenses](/help/expenses) — where the cost figures are recorded.
- [Financing](/help/financing) — where the lender figures come from.
- [Help centre](/help) — every other page.
