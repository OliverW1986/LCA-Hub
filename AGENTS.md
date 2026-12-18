# LCA chapter portal

## Work in small steps

- Start with `git status -sb`. Preserve existing edits and staged work. Trace the relevant symbol and nearest test before widening the search.
- Locate the required Next.js guide with `rg -i -m 6 'topic' node_modules/next/dist/docs/llms.txt`. Paths are relative to the index. Use `rg -n '^##' file` to select sections.
- Reuse prior results. Skip generated files, dependency trees and lockfile dumps. Summarize changes, checks and remaining risks without pasting logs.

## Where to work

- `@/` maps to `src/`. Follow nearby patterns in `src/app` (routes), `src/features` (logic and actions) and `src/components` (shared UI).
- Reuse `src/server/access.ts` and `src/server/supabase.ts`. Preserve server authorization, MFA and row-level security. Never log or commit secrets or real member data.
- Append timestamped SQL files to `supabase/migrations/`. `infra/bin/migrate` verifies applied checksums.

## Verify the change

- Match CI with Node 24 and `npm ci` on fresh checkouts. See `docs/local-setup.md` for preview and local Supabase.
- Add regression tests for behavior changes. Iterate with `node --test --test-name-pattern='form' tests/workflows.test.ts` or similar.
- Code changes → `npm run check` (lint, typecheck, unit tests). Docs only → check links and diff.
- Before app PRs → `npm run build && npm run test:browser`. Playwright starts the standalone build. Install Chromium once with `npx playwright install chromium`.
- SQL or permissions → extend and run `supabase/tests/workflows.sql` on a migrated, disposable database. Follow the database job in `.github/workflows/ci.yml`.

## Git workflow

- Continue on the task branch. For a large project or substantial change, start on a dedicated branch. From a clean worktree, run `git fetch origin`, verify the base, then `git switch -c codex/<topic> origin/master`. Keep iterative pushes on the task branch to avoid repeated CI runs on `master`.
- Review `git diff --stat`, relevant hunks and untracked files. Run `git diff --check`. Never rewrite shared history.
- Commit when explicitly requested. For major changes, also commit once the relevant checks pass and the user confirms the change works as intended. No separate commit request is needed after confirmation.
- Stage only task hunks with `git add -p` and new files by path. Review `git diff --cached` and run `git diff --cached --check`. Keep commits focused with imperative subjects.
- Push, open PRs, merge or tag only when requested. Default to draft PRs describing changes, checks and migration impact. A `v*` tag can publish an image.
- After pushing to `master`, run `bash scripts/wait-for-ci.sh 1` with an authenticated GitHub CLI (`gh auth login`). It waits for the push run for the checked-out branch and commit, prints its URL and shows failed job logs.
- On exit 1, fix failures caused by your changes, commit and push, then rerun with round `2` or `3`. Keep the round number across fix commits. On exit 0, share the passing run link. On exit 2, resolve the tooling or run lookup issue without advancing the round. On exit 3, stop automatic fixes and pushes, report the run link and remaining failures, and wait for direction. If `gh` is unavailable, use the GitHub connector and apply the same three-round limit.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
