---
title: Settings
group: Agency
summary: The agency's own details, its currency and time zone, its logo and the wording printed on its contracts.
permission: organization.view
---

> **In short** — everything on this page belongs to the agency, not to you,
> with one exception: the notification preferences are yours alone. Everyone
> can read these settings; changing them takes more access, and every section
> that needs it says so beside its own heading.

![The general section of Settings](/help/settings-01-general.jpg)

Settings is a dozen unrelated sections rather than one long page, so it shows
one at a time. A half-finished edit survives a look at another section, and the
rail marks any section still holding one.

The rail groups them four ways. **Agency** is who the business is — its general
details, its regional defaults and its logo. **Rental operations** is everything
that shapes a hire: rental policies, taxes, optional products, the contract
wording and the public booking page. **Preferences & security** is yours rather
than the agency's. **Administration** holds closing the account, and About.

General and Regional are one form and save together — they are one record, and
splitting the save would mean two round trips to change an address and a
currency. The other sections save on their own.

## Record the agency's own details

<!-- permission: organization.update -->

**General** holds the trading name, the registered legal name where it differs,
the tax identifier, an email, a phone number, a website and the business
address.

These are not decoration. They appear across the workspace and at the head of
the contracts and receipts the agency issues, so a blank address line is a
blank address line on the paperwork a customer takes away.

## Set the currency, time zone and language

<!-- permission: organization.update -->

**Regional** decides three things, and each of them reaches further than it
looks:

- **Default currency** applies to records written from now on. Existing records
  keep the currency they were written in, and nothing in {{productName}}
  converts between currencies — so changing this does not restate history, it
  starts a second currency in the agency's books.
- **Time zone** is the agency's own idea of today. Collection and return times,
  the day the Calendar opens on, and the month boundaries every report uses all
  come from it.
- **Language** sets how numbers, dates and money are formatted.

These apply to the agency, not to your account.

## Upload the agency logo

<!-- permission: organization.update -->

**Branding** takes a PNG, JPEG or WebP of up to 2 MB. It appears in the
sidebar, on contracts and on receipts.

## Write the contract wording

<!-- permission: organization.update -->

**Contract terms** is where the agency's own paperwork is written, and it holds
wording and nothing else: five clauses under **Contractual policy clauses** —
fuel, mileage, late return, damage and deposit — then the full terms and
conditions and a one-line footer. Seven pieces of text, all of them yours.

Each clause prints as its own paragraph, in that order, and an empty one is left
out rather than printed blank. The terms and conditions print after them.

The rest of Rental operations is configuration rather than wording, which is why
it sits beside Contract terms rather than inside it:

- **Rental policies** holds the default security deposit asked for on a new
  reservation. Existing reservations keep the amount they were confirmed with,
  and a manager can adjust or waive a confirmed requirement with a reason. Enter
  0 when no deposit is required.
- **Taxes** holds the taxes the agency charges — a code, a name, an exact rate
  and an optional registration number that prints on documents. No jurisdiction
  is assumed and nothing is configured for you; until a tax is added, new
  charges are untaxed.
- **Optional products** holds the extras staff can add to a hire, each with a
  price, a pricing basis and the taxes that apply to it.
- **Protection & waivers** configures the optional products that are protection
  packages — the ones whose lifecycle is set to full-duration protection. A
  package is created, named, priced and taxed under Optional products; this
  section adds what makes it protection: how it is classified, the excess the
  renter keeps, the conditions and exclusions you write for it, which vehicles
  it applies to, and whether it is offered at checkout at all.

**A package is not offered until you say so.** A package can be fully described
and still never reach a customer: the switch is separate, and until it is on,
staff cannot sell the package and the database refuses a hire that claims they
did. The section says which state each package is in rather than leaving you to
infer it.

{{productName}} is not an insurer and does not assume an agency is licensed to
act as one. A damage or theft waiver is a contractual agreement between the
agency and the renter; liability and personal accident cover are usually
regulated insurance products that only a licensed seller may offer. Classifying
a package records what the agency says it sells — it is not advice that it may
be sold. No excess, condition or exclusion is ever supplied or suggested: every
word a renter reads is one the agency wrote.

The deposit is split across two of these on purpose. The _amount_ is a number
the product acts on, so it is a rental policy; the _clause_ explaining when it
is taken and when it comes back is a term of the contract, so it stays in
Contract terms. Damage splits the same way, in three places rather than two:
the package is an optional product, its coverage conditions and exclusions are
per-package text under Protection & waivers, and the damage clause printed on
every contract stays under Contract terms. The first two describe one thing a
customer may buy; the last is the agency's wording for every hire.

Two things to be clear about:

- **{{productName}} supplies no legal text.** The terms are written by the
  agency or its lawyer. There is no template here and no default wording.
- **Contracts already issued do not change.** A document is a snapshot of what
  was agreed when it was issued. New wording reaches the next contract, not the
  last one.

A tax rate is entered under Taxes as an exact percentage — 9.975 is kept as
9.975 — and applies to charges written from then on.

## Choose what you are told about

**Notifications** lists the categories of reminder you can receive, and a
switch for each. Changes save as you make them.

This one is personal. Muting a category silences it for you, in this agency,
and changes nothing for a colleague. There is no agency-wide notification
policy and no way to edit somebody else's inbox.

There are no email, text-message or push switches here, because none of those
channels is delivered. A switch that turns on nothing is worse than an absent
feature: it makes somebody believe they will be told.

## Check which build you are running

**About** names the product, the version and who made it. It is the quickest
way to answer "which build is this" when something is being looked into.

## If it goes wrong

**Everything is greyed out.** A banner at the top says why: you may read these
settings but not change them. The values are shown to everyone, because knowing
the agency's currency and time zone matters to whoever is writing contracts.

**I changed the currency and the old figures look wrong.** They are not wrong.
Every existing record keeps the currency it was written in, and nothing is
converted. The agency now has two currencies in its books, and reports will
show figures for one at a time and say which.

**Times are an hour out.** Check the time zone here before anything else.
Collection and return times, and the agency's own idea of today, are all read
from it.

**The new terms are not on a contract I just printed.** The contract was issued
before the terms were saved. Reissue it and the new version carries the new
wording.

**A policy printed as an empty heading.** It will not — an empty policy is left
out of the document entirely.

**The logo was refused.** PNG, JPEG and WebP up to 2 MB.

**I cannot find the tracking freshness windows.** They are agency settings, but
there is no screen to change them in this build. The tracking badges describe
theirs in words, starting from ten minutes and two hours.

**Where is the compliance warning window?** Settings → Rental operations →
Rental policies, under "Compliance reminders". It is how many days before a
document expires you want to be warned — between 1 and 365, thirty by default.
It decides when the warning appears and nothing else: a document is in force
until its own expiry date whatever this is set to.

## Where to go next

- [Rentals](/help/rentals) — the contracts this wording is printed on.
- [Notifications](/help/notifications) — what each category actually sends.
- [Team](/help/team) — who can change any of this.
- [Help centre](/help) — every other page.
