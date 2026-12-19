# ACCOUNT_CLOSURE_RUNNER_SECRET and CLOSURE_OPERATOR_EMAIL — the both-sides procedure

Status: OWNER ACTION. Nothing here has been executed. No secret has been generated,
set, printed or stored by this agent.

---

## 1. The enforced minimum, and how the comparison is made

OBSERVED — `E:\pevvy-master-integration\supabase\functions\_shared\account-closure.ts`:

```
export const MIN_RUNNER_SECRET_LENGTH = 32

export function isAuthorizedRunner(authorization: string | null, secret: string): boolean {
  if (secret.length < MIN_RUNNER_SECRET_LENGTH || authorization === null) return false
  const match = /^Bearer (.+)$/i.exec(authorization.trim())
  if (!match) return false
  const given = match[1]!
  let diff = given.length ^ secret.length
  for (let i = 0; i < secret.length; i += 1) {
    diff |= (given.charCodeAt(i) || 0) ^ secret.charCodeAt(i)
  }
  return diff === 0
}
```

Floor: **32 characters** (`secret.length < 32` fails closed — an unset or short
configured secret refuses _every_ caller, including the legitimate scheduler).

Comparison method: **constant-time**. The loop always runs over the _configured
secret's_ length regardless of what the caller sent; a length mismatch is folded
into the same XOR accumulator (`diff = given.length ^ secret.length`), so timing
leaks neither the length nor any character. `charCodeAt(i) || 0` keeps a short
caller value from short-circuiting.

Consequences for how you generate the value:

- `secret.length` is **UTF-16 code units**, not bytes. Use ASCII only — a
  multi-byte character counts differently than you expect and gains you nothing.
- The header must be exactly `Authorization: Bearer <secret>`. The regex is
  case-insensitive on `Bearer` and the header is trimmed, but **the secret itself
  is compared verbatim** — a trailing newline or space breaks it.
- Avoid `+`, `/`, `=`, `$`, backticks and quotes. Recommended alphabet: **lower-case
  hex**, which survives every shell, env file and dashboard field unchanged.

Both functions use the same gate:

- `account-closure/index.ts` → `runIfAuthorized(...)` → bare `401` on failure.
- `account-closure-notice/index.ts` → `resolveNoticeCaller(...)`; a bearer that is
  _not_ the runner secret falls through to the **user path**, not to a refusal.

---

## 2. Can the existing GitHub value be reused? NO — and the reason is not the one expected

OBSERVED (read-only, `gh variable list` / `gh secret list` on
`wiredmediadigital/atlas-car-rental-saas`):

```
SUPABASE_FUNCTIONS_URL   https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1   2026-11-11T18:01:54Z
ACCOUNT_CLOSURE_RUNNER_SECRET                                                     2026-11-11T18:01:53Z
```

`ysnumxtzcgzyabrghxwq` is **PRODUCTION**.

OBSERVED (`gh run list --workflow=account-closure.yml`, and the log of run
`50266902727`, 2026-12-18): the schedule is `state: active`, has run daily and
**succeeded every day**, and the log reads:

```
FUNCTIONS_URL: https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1
account-closure-notice answered HTTP 200
account-closure            answered HTTP 200
```

Two things follow, and they govern everything else in this document:

1. **The existing GitHub secret is PRODUCTION's runner secret.** It is paired with
   a production deployment of both functions that is live, configured and
   answering 200. It is not a stale leftover.
2. **It cannot be read back.** GitHub Actions secrets are write-only; `gh secret
list` returns name and `updated_at` only, there is no read API, and the runner
   log masks it as `***`. So there is no way to copy it onto staging even if that
   were desirable.

Therefore: **a fresh secret must be generated for staging, and it must be set on
the staging Supabase project ONLY.**

> **DO NOT overwrite the repository secret `ACCOUNT_CLOSURE_RUNNER_SECRET`.**
> It is a single repository-level value shared by every run of the workflow, and
> the workflow points at production. Overwriting it with a staging value makes the
> next production run answer 401, the job goes red, and from that day production
> closures are suspended but never purged and operator notices are never retried —
> which is precisely the failure the workflow exists to prevent.
>
> This supersedes recommendation **R7 / OA-3** in
> `Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md`
> ("Set the GitHub repository secret … to the same value as R3"). That report
> recorded the GitHub side as **unverified** (its finding D-9). It is now verified,
> and the recommendation is unsafe as written.

### What "both sides" therefore means here

"Both sides must match" is still true — but the two sides are _per environment_:

| Environment                       | Function side (Supabase secret)      | Scheduler side                                                                                      |
| --------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Production `ysnumxtzcgzyabrghxwq` | already set, matching — do not touch | repo secret `ACCOUNT_CLOSURE_RUNNER_SECRET` + repo variable `SUPABASE_FUNCTIONS_URL` — do not touch |
| Staging `yeklucfthspvejlkffln`    | **ABSENT — must be created**         | **none exists** — see options below                                                                 |

Options for the staging scheduler side (OWNER DECISION — item D-2):

- **(A) No scheduler on staging. Drive it by hand.** Acceptance runs invoke the two
  functions directly with `curl`, using the new staging secret from the owner's own
  machine. Nothing in GitHub changes, production is untouched. **Recommended** —
  it is sufficient for every acceptance case in `ac_staging_acceptance_plan.md`,
  and a staging environment does not need an unattended daily purge.
- **(B) A GitHub _environment_ named `staging`** carrying its own
  `ACCOUNT_CLOSURE_RUNNER_SECRET` and `SUPABASE_FUNCTIONS_URL`. Environment-scoped
  values shadow repository ones for jobs that declare `environment:`. This requires
  **editing `.github/workflows/account-closure.yml`** (adding `environment:` and a
  dispatch input), which is a tracked-file change and out of scope for this package.
  Only do this if staging genuinely needs an unattended daily drain.
- **(C) Point the existing repo variable at staging.** **Rejected.** It would
  silently move the production purge runner onto staging.

---

## 3. Generating the value — Windows PowerShell, nothing echoed

All of the following runs in **one** PowerShell session. The value never reaches
the screen, a file, a command line, or the shell transcript.

### 3.0 — Turn off history capture for this session, first

```powershell
Set-PSReadLineOption -HistorySaveStyle SaveNothing
```

### 3.1 — Generate 32 random bytes as 64 lower-case hex characters

```powershell
$bytes  = [byte[]]::new(32)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
```

`RandomNumberGenerator.Fill` is a CSPRNG. **Do not use `Get-Random`** — it is not
cryptographic.

### 3.2 — Confirm the length WITHOUT revealing the value

```powershell
$secret.Length    # prints 64. A length is not a secret. Must be >= 32.
```

If this prints anything below 32, stop: both functions will refuse every caller.

### 3.3 — Set it on the STAGING Supabase project

**Preferred — the Supabase Dashboard.** This is the only route that puts the value
neither on a command line nor in a file.

```powershell
Set-Clipboard -Value $secret
```

Then, in the browser, in project **`yeklucfthspvejlkffln`** (confirm the ref in the
URL before typing anything):
**Project Settings → Edge Functions → Secrets → Add new secret**

- Name: `ACCOUNT_CLOSURE_RUNNER_SECRET`
- Value: paste (Ctrl+V)

Then clear the clipboard immediately:

```powershell
Set-Clipboard -Value ' '
```

**CLI alternative, if the dashboard is not available.** The Supabase CLI has no
stdin mode for `secrets set`; `NAME=value` on the command line would land in the
process table and, on some shells, in history. The least-bad CLI route is a
short-lived env file that is overwritten and deleted in the same block:

```powershell
$tmp = Join-Path $env:TEMP ([guid]::NewGuid().ToString() + '.env')
try {
  Set-Content -Path $tmp -Value ("ACCOUNT_CLOSURE_RUNNER_SECRET=" + $secret) -NoNewline -Encoding ascii
  npx supabase secrets set --env-file $tmp --project-ref yeklucfthspvejlkffln
} finally {
  if (Test-Path $tmp) {
    # overwrite before unlinking
    Set-Content -Path $tmp -Value ('0' * 4096) -NoNewline -Encoding ascii
    Remove-Item $tmp -Force
  }
}
```

> Note the explicit `--project-ref yeklucfthspvejlkffln`. `supabase/.temp/project-ref`
> currently reads `yeklucfthspvejlkffln`, so the linked project is already staging —
> the flag is belt-and-braces so a future re-link cannot redirect this command.

### 3.4 — For reference only: the `gh secret set` stdin form

This is the correct _shape_ of the GitHub-side command, recorded because the brief
asks for it. **Do not run it against `ACCOUNT_CLOSURE_RUNNER_SECRET` at repository
scope** — see §2.

```powershell
# stdin form: the value is never an argument, never in argv, never in history
$secret | gh secret set SOME_SECRET_NAME -R wiredmediadigital/atlas-car-rental-saas
```

If option (B) in §2 is chosen, the environment-scoped form is:

```powershell
$secret | gh secret set ACCOUNT_CLOSURE_RUNNER_SECRET `
  -R wiredmediadigital/atlas-car-rental-saas --env staging
gh variable set SUPABASE_FUNCTIONS_URL `
  -R wiredmediadigital/atlas-car-rental-saas --env staging `
  --body "https://yeklucfthspvejlkffln.supabase.co/functions/v1"
```

(The variable is not a secret and may be passed as `--body`.)

### 3.5 — Keep it for the acceptance run, then destroy it

The acceptance plan needs the same value as a bearer token. Keep it in `$secret`
in this one session and use it directly:

```powershell
# Note: the value is interpolated into a header object, not into a command string.
$headers = @{ Authorization = "Bearer $secret"; 'Content-Type' = 'application/json' }
Invoke-RestMethod -Method Post -Uri "https://yeklucfthspvejlkffln.supabase.co/functions/v1/account-closure" `
  -Headers $headers -Body '{}'
```

Do **not** use `curl.exe -H "Authorization: Bearer $secret"` — that places the
secret in argv where other processes can read it.

When finished:

```powershell
Remove-Variable secret -ErrorAction SilentlyContinue
[Array]::Clear($bytes, 0, $bytes.Length)
Remove-Variable bytes, headers -ErrorAction SilentlyContinue
Set-Clipboard -Value ' '
```

Then close the PowerShell window.

---

## 4. `CLOSURE_OPERATOR_EMAIL`

OBSERVED: absent from the 16 staging function secrets. Read at
`supabase/functions/account-closure-notice/index.ts:154` as
`Deno.env.get('CLOSURE_OPERATOR_EMAIL')`.

What happens while it is unset (OBSERVED,
`supabase/functions/_shared/closure-notice.ts`, `sendOperatorNotice`):

- the function logs the fixed line `account-closure-notice: no operator address configured`
- the notice is recorded `not_configured` (no attempt counted)
- `sendOperatorNotice` returns false → `operatorUndelivered` increments
- the runner path answers **HTTP 500** → the scheduled job goes red every run

`RELEASE.md:121-127` calls this "a hard item, not an optional integration: it is
the only prompt for the operator to cancel a closing agency's Stripe subscription.
If it is missing, a closed agency keeps being billed while its data sits unpurged,
and nothing in the product says so."

### OWNER DECISION — which address

`Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md:848`
records the open action: _"Set `CLOSURE_OPERATOR_EMAIL` — and decide whether it
should be a **shared mailbox** rather than the personal one `INFRASTRUCTURE.md`
says it currently is."_

**Recommendation: a shared, monitored mailbox**, e.g. a distribution list or
ticketing alias that more than one person reads, on the same domain
`TEAM_EMAIL_FROM` is verified for with Resend.

Reasons, all of them specific to what this address does:

- It is the **only** signal that a closing agency's Stripe subscription still needs
  cancelling. A personal address means one person's leave, illness or departure
  silently converts into "data retained past the date the privacy policy promised
  to delete it", with the daily job going red and nobody reading it.
- The operator channel is **uncapped** — `20261110100300` deliberately removed the
  three-attempt limit, so a wrong or dead address produces a red run _every day,
  for ever_, with no self-healing.
- It receives the agency's **legal name and organization id** — business data that
  belongs in an operator inbox, not a personal one.
- A personal address is also a joiner/leaver liability: nothing in the product
  re-prompts when it stops being monitored.

**ASK THE OWNER TO NAME THE ADDRESS.** This agent has not guessed one, has not
read one out of `INFRASTRUCTURE.md` or any `.env` file, and will not use the
owner's personal address. Set it by the same dashboard route as §3.3 (it is not a
secret in the cryptographic sense, but it is server configuration and must never
carry a `VITE_` prefix — see `RELEASE.md:57`).

---

## 5. Checklist of exact names

Supabase function secrets, staging `yeklucfthspvejlkffln` — to ADD (2):

| Name                            | Source              | Notes                                 |
| ------------------------------- | ------------------- | ------------------------------------- |
| `ACCOUNT_CLOSURE_RUNNER_SECRET` | newly generated, §3 | >= 32 ASCII chars; 64 hex recommended |
| `CLOSURE_OPERATOR_EMAIL`        | owner names it      | shared monitored mailbox              |

Already present and required by these two functions (no action):
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`,
`TEAM_EMAIL_PROVIDER`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM`, `TEAM_APP_URL`.

GitHub `wiredmediadigital/atlas-car-rental-saas` — **NO CHANGES** unless option (B)
is chosen by the owner.
