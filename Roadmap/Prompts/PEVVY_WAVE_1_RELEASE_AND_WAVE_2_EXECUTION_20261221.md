# PEVVY — Wave 1 Controlled Staging Release and Wave 2 Parallel Execution

## Authority and limits

This prompt records the owner's 2026-12-21 directive. It authorizes conditional promotion of Wave 1 candidate `0583840d3fa539ea22942ee8b1b92e547571e876` and migration `20270101100000_wave1_deposit_integrity.sql` to staging project `yeklucfthspvejlkffln`, only after security, recovery, exact-CI and operational gates pass. It authorizes Wave 2 local development on a separate worktree based on the Wave 1 candidate for the Expenses dashboard redesign and any other explicitly approved, dependency-ready Core work. It authorizes a separate read-only/local investigation of the historical billing-webhook failures.

Production is unauthorized. No account-closure activation, F2 deposit policy implementation, Marketing/Broker work, Stripe replay, unauthorized migration, infrastructure change or weakening of security/release gates is authorized. Preserve dirty/untracked roadmap work and keep worktrees isolated.

## Required tracks

A. Verify exact source, migration checksum, ancestry, live migration parity and exact-candidate CI. Run targeted native PostgreSQL checks for derived-value GUC spoofing. A material vulnerability blocks promotion and triggers a narrowly scoped local correction. Obtain fresh recovery/writer/isolation evidence; do not reuse a prior drain. Migration precedes non-force exact-source promotion. Verify hosted deployment and restore controls before owner UAT.

B. Develop the approved Expenses dashboard presentation in a separate worktree/branch off the certified Wave 1 candidate. Preserve data sources and financial semantics. Do not implement unsettled automatic deposit, eligibility, DNR or booking conversion policies; consolidate those decisions.

C. Investigate staging billing-webhook HTTP 500 evidence without replay, billing mutations, Stripe configuration changes or Edge Function deployment. Distinguish source-backed failure paths from an established historical root cause.

## Deliverables

Produce Wave 1 release, Wave 2 implementation/certification and Wave 2 owner-decision reports. Update the canonical Master Roadmap, Feature Tracker, Core Product execution checkpoint and Owner Decision Register. Distinguish implemented, technically certified, deployed and owner-accepted states.
