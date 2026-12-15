# PEVVY Design Standards

This document is the user-interface reference for PEVVY. It records the current system and the standards for new or directly affected work; it does not authorize an application-wide redesign.

## Product principles

- Keep PEVVY simple, clean and professional for daily rental operations.
- Prefer the shortest workflow that safely records the agency's decision.
- Show the information needed for the current task and disclose detail when it helps a decision.
- Reuse existing components and patterns. Do not add competing workflows, visual systems or dependencies.
- Make financial and lifecycle meaning explicit. Do not rely on colour or an icon alone.

## Current visual system

The interface uses Tailwind CSS 4 and the “Depot” tokens in `src/styles/index.css`.

- Surfaces use `canvas`, `surface`, `surface-muted` and `surface-inset` tokens. Structure uses the `line` tokens; shadows are reserved for raised or overlay surfaces.
- The brand accent is the deep pine `brand` ramp. Positive, information, caution and critical meanings use their matching semantic ramps. Do not borrow a status colour for decoration.
- Interface text uses the system sans stack; identifiers use the mono stack. Financial amounts use tabular numerals where aligned, following existing `data-numeric` patterns.
- Keep borders and radii restrained (`rounded-md` for controls and compact panels, `rounded-lg` for cards). Use spacing utilities already present in nearby components.
- Light appearance is the current supported theme. There is no dark-theme token set or dark-mode switch in the current application; do not imply dark-mode support or add a second theme as part of an unrelated feature.

## Components and interaction

- Inspect and reuse `src/components/ui` before adding a control. Use `Field` with visible labels and field-specific errors, `Input`, `Select`, `Button`, `Card`, `Badge`, `Alert`, `Dialog` and `EmptyState` where they fit.
- Use native buttons for actions and links for navigation. Keep a visible `focus-visible` indicator and preserve keyboard operation.
- Keep loading, empty, validation and failure states understandable and recoverable. Explain what the person can do next when an action fails.
- Keep primary actions visually distinct. Use progressive disclosure for infrequent or exceptional inputs.
- Let content wrap at narrow widths. Avoid fixed-height text regions and controls that require hover to become visible.

## Semantic icons

Use `lucide-react`, the existing icon dependency. Do not add an icon package, uploadable icons or per-record icon configuration.

- Reuse the mappings in the owning feature. Use a consistent `size-4` glyph, the library's default stroke, and align icons with text using `inline-flex items-center gap-2` or the local equivalent.
- Decorative icons use `aria-hidden="true"`. An icon-only action needs a concise accessible name that describes the action and target; keep visible text for important or unfamiliar actions.
- Prefer these category mappings in Optional Products: shield/check for protection, users for additional driver, baby/seat for child seat, truck for delivery, map pin for collection, sparkles for cleaning, receipt for administrative fee and package for other. Use a package fallback for supported categories without a specific mapping.
- Use existing semantic status icons for locked, archived, committed, success, warning and error states. Pair the icon with a visible label; colour and shape alone are insufficient.
- Pricing bases use simple recurring/calendar/quantity icons only when they aid scanning; retain the words “Per day”, “Per rental” and “Per unit”.

## Financial and lifecycle presentation

- Follow the existing distinction between subtotal/net charges, individual taxes, total/gross, payments, amount due, customer credit and deposits. A deposit is not rental revenue or a payment against the rental charge.
- Format amounts with existing money helpers and the document or rental currency. Align figures consistently and retain readable tax names, rates and amounts.
- Financial or lifecycle visualizations must consume authoritative server facts. Do not implement a second client pricing, tax, service-period, refund or settlement engine.
- A rental duration timeline uses text labels as well as semantic colour and icons. It may group consecutive periods for long rentals. It must not suggest controls or refunds that the server policy disallows.
- Preserve immutable rental, tax, invoice, credit and payment facts. Never update an issued document to make a display match a new catalogue value.

## Reusable UI/UX certification checklist

- Existing components and tokens reused; any exception explained.
- Semantic icon mapping, fallback, accessible names and visible labels checked.
- Typography, spacing, DOM order, keyboard operation and focus indicators checked.
- Narrow viewport and 200% zoom checked; long strings and supported locales considered.
- Loading, empty, validation, error, disabled and archived states checked.
- Financial presentation reconciles to authoritative facts where applicable.
- Browser validation states the exact route and states exercised. Screenshots are attached when available; source inspection alone is not visual certification.
- Unavailable checks are marked not verified. Material deviations and deferred inconsistencies are documented without turning them into unrelated redesign work.
