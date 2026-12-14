# REVIEW.md

Instructions for any reviewer of this repository — human or agent. Keep it short: if it grows past one screen, split by directory (a `REVIEW.md` in a subfolder overrides this one for that subtree).

## What failure looks like here

<!-- One line per area: the way this code *actually* broke. Add only failures observed in this project, e.g. "- **Background jobs** — fail when not idempotent: a retry must never charge, send or write twice." -->


## Always flag as Important

- Behaviour change without a test that would fail if the change were reverted.
- Errors swallowed or turned into `null`/defaults at a system boundary.
- Any secret, token or `.env` content in the diff.
- Auth or permission checks removed, moved after the action, or bypassed.

## Do not flag

- Formatting and import order — the formatter and linter own them.
- Naming preferences, unless a name is actively misleading.
- Suggestions to add abstractions for code used in one place.

## Skip these paths

- `**/*.lock`, `**/generated/**`, `**/__snapshots__/**`, `dist/**`

## Evidence and output

- Every finding cites `file:line` and the code that proves it. No guesses from names.
- At most 3 nits per review.
- Start the summary with the count. If there is nothing to fix, say so plainly.

## Recurring rules

<!-- Promote here any comment that shows up in 2+ reviews. One line each, with the date and why. Move it to a lint rule when one can enforce it. -->
