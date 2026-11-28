# Security Deposit Management — screenshots

**This directory is empty on purpose.**

No browser or visual verification was performed for WP5, and none is claimed. The
responsive work was verified structurally instead: four layout-contract tests assert that
the deposit panel stacks on a phone, truncates long amounts inside `min-w-0` containers,
wraps long release reasons, and carries no fixed pixel widths.

**jsdom has no layout engine**, so those tests prove the overflow-prevention classes are
present — not how anything looks.

Screenshots belong here after the owner's acceptance pass, or after a browser session
against deployed staging once the five WP5 migrations are applied. Until then an empty
directory is the honest state.
