# Project 1000 Commercial Strategy

Status: M0 strategy boundary, not a forecast or approval.

## Customer profile

Primary prospective customers are independent and growing car rental operators, including airport, luxury, corporate, and long-term rental businesses. The registry’s launch groups are proposed priorities, not validated market rankings.

## Commercial objectives

- Establish a reusable international marketing foundation.
- Preserve the existing conversion path to `/sign-up` and `/sign-in`.
- Use the existing public pricing source without changing pricing or Stripe.
- Prepare measured country content for later owner-approved publication.
- Defer country-specific commercial, payment, tax, privacy, and language approval to qualified reviewers.

## KPI definitions and source-of-truth boundaries

| KPI | Definition | Source of truth / M0 status |
|---|---|---|
| Active paying customer | An organization with an active paid subscription at the measurement timestamp, excluding trial-only or canceled states. | Billing provider/subscription record; no new analytics source created in M0. |
| MRR | Sum of normalized recurring monthly subscription value for active paid subscriptions. | Billing provider plus approved normalization rules; UNVERIFIED for international currencies. |
| ARR | MRR multiplied by 12 under the approved recurring-revenue definition. | Derived from approved MRR; not a GAAP or cash-revenue statement. |
| ARPA | MRR divided by active paying customers for the same period. | Derived from approved MRR and customer count; UNVERIFIED without an approved reporting pipeline. |
| Churn | Canceled active-paying customers or recurring revenue over a defined cohort period, with customer/revenue denominator specified before reporting. | Billing/subscription history; definition requires owner approval. |
| Trial conversion | Trials that become active paying customers divided by eligible completed trials for the selected cohort. | Auth/signup and billing lifecycle records; no instrumentation added in M0. |

Marketing page views and CTA events are future event concepts only. A visitor’s country must not be inferred from the page they viewed.

## Deferred work

Analytics instrumentation, attribution, demo booking, sales workflow improvements, comprehensive keyword research, country legal/tax/payment research, and public country publication are deferred to later authorized phases.

