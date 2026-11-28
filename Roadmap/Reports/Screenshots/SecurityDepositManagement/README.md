# Security Deposit Management — screenshots

## What is here

**One screenshot:** `01-deployed-signin-unauthenticated.jpg` — the deployed WP5 staging
release rendering its sign-in page at desktop width, 2026-11-28.

It proves the deployed application loads and renders. **It shows nothing of the deposit
work**, because the deposit panel is behind authentication.

## What is NOT here, and why

**No screenshot of the deposit panel, the Financials tab, or any deposit dialog.**

Two separate reasons, both recorded rather than glossed:

1. **No authenticated session was available.** The staging application redirects to sign-in,
   and entering credentials is not something this process does. Every deposit screen is
   behind that redirect.

2. **Per-viewport capture did not work.** The browser window was resized to tablet
   dimensions and the captured frame did not change — the two images were byte-identical
   (same SHA-256). Saving them as "desktop" and "tablet" would have been a fabricated
   responsive check, so only one image was kept.

## What stands in for it

Four **layout-contract tests** in `src/features/rentals/components/deposit-panel.test.tsx`
assert that the panel stacks to one column on a phone, truncates long amounts inside
`min-w-0` containers, wraps long release reasons, and carries no fixed pixel widths.

**jsdom has no layout engine.** Those tests prove the overflow-prevention classes are
present and stay present. They prove nothing about appearance, and they are not browser
evidence.

## What this means for acceptance

Responsive and visual verification of the deposit workflows is **retained in full for the
owner's manual acceptance pass** — scenario 10 of the acceptance plan. It has not been done
by anyone yet.
