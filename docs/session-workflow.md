# Session Workflow

RaidGuild Accounting work may continue across multiple Codex sessions,
branches, and pull requests. Rebuild the working context deliberately before
editing, and keep each change bounded by an agreed outcome.

## Sources of Truth

Use these sources in order:

1. The user's current request, acceptance criteria, and explicit decisions.
2. The reviewed `main` branch as the implementation baseline.
3. The current repository code, `README.md`, and durable documents in `docs/`.
4. Reviewed local changes on the active feature branch.

Older handoffs, attachments, brainstorms, and chat history are useful context,
but they are not authoritative when they conflict with the current request or
repository. Surface conflicts instead of silently choosing one.

## Start Every Session This Way

1. Confirm the repository, current branch, and worktree status. Preserve
   unrelated user changes.
2. Read every applicable `AGENTS.md` from the repository root down to the
   directories likely to change.
3. For Next.js work, read the relevant installed guide in
   `node_modules/next/dist/docs/` before editing. This repository may use APIs
   and conventions that differ from prior Next.js versions.
4. Read the durable workflow that applies to the task:
   - `docs/pr-review-workflow.md` before handling PR review feedback;
   - `docs/tagging-workflow.md` before preparing or publishing a release tag.
5. Inspect the implementation, tests, migrations, configuration examples, and
   documentation directly related to the request.
6. Restate the goal, important non-goals, likely files or systems, and proposed
   verification when the task is broad or ambiguous.
7. Identify any decision that would materially change product behavior,
   architecture, dependencies, data, privacy, security, cost, or external
   state. Ask the user before making that decision.
8. Break substantial work into sequential tasks and keep the user informed
   while work is in progress.

Do not require a new planning round for a narrow, already-approved change.
Proceed with reasonable, reversible assumptions when the repository resolves
the details and the result remains within the agreed scope.

## Planning Checklist

Before substantial implementation, establish the relevant parts of:

- user-visible outcome and non-goals;
- technical approach and affected trust boundaries;
- data model and migration requirements;
- environment variables and secret-handling requirements;
- external APIs, on-chain reads, storage, or payment behavior;
- dependencies or services that would be added;
- testing and verification commands;
- preview and manual-QA expectations;
- branch, commit, and PR boundary;
- proportional independent-review strategy.

Explain and obtain agreement before introducing a dependency, service,
foundational pattern, destructive migration, or material expansion of scope.

## Implementation Rules

- Keep changes within the agreed feature or fix.
- Treat `main` as the reviewed baseline and use a clearly named feature branch
  before publishing work.
- Preserve existing and unrelated worktree changes.
- Keep real financial data, wallet and treasury configuration, RPC URLs,
  tokens, private hostnames, bank data, and internal-only notes out of source,
  tests, logs, screenshots, and documentation.
- Keep `.env` and other local secret files ignored. Read only the exact
  credential needed for an approved workflow, and never print or persist it.
- Do not install dependencies or agent tooling unless the task requires them
  and the choice has been agreed.
- Do not start or expose a development server unless implementation or
  expected QA requires it.
- Make database migrations backward-compatible with plausible application
  deployment ordering. Prefer expand-and-contract changes and inspect the
  generated SQL.
- Use conventional commit messages.
- Do not stage, commit, push, open or update a PR, post GitHub replies, resolve
  review threads, apply migrations to shared databases, or publish releases
  without explicit user approval.

## Verification

Verification should be proportional to the change and should exercise failure
paths as well as success paths.

Common checks are:

- `pnpm lint`
- `pnpm test:unit`
- `pnpm build`
- focused Playwright tests, or `pnpm test:e2e` when the change has broad UI
  consequences
- `pnpm db:generate` for schema changes, followed by confirmation that no
  ungenerated schema changes remain
- `git diff --check`

Apply additional scrutiny where appropriate:

- For UI changes, test the affected roles and relevant mobile, tablet, and
  desktop viewports. Provide a focused manual-QA checklist when visual or
  interactive judgment is material.
- For database changes, inspect SQL for data loss, locks, constraints,
  reversibility, and compatibility with old and new application versions.
- For authentication, authorization, payments, exports, and external APIs,
  test rejection, replay, timeout, unavailable-source, and privacy behavior.
- For documentation-only changes, validate links, commands, file names, and
  repository-specific claims. Do not run unrelated expensive suites solely for
  ceremony.

Record exactly what passed, what was not run, and why.

## Sequential Commit Gates

When a feature is intentionally split into multiple commits:

1. Implement only the current commit's agreed scope.
2. Run proportional verification.
3. Freeze implementation edits and review the exact candidate diff against its
   intended parent.
4. Resolve findings and rerun affected checks.
5. Complete any meaningful manual QA.
6. Present the scope, evidence, review disposition, and QA disposition to the
   user.
7. Wait for explicit approval, stage only the reviewed files, inspect the
   staged diff, and create the approved commit.
8. Start the next commit only after the current boundary is complete.

If implementation accidentally spans several planned commits, preserve the
work but reconstruct and review each candidate boundary before describing it
as sequentially verified.

## Independent Review Gate

Run an independent review after a PR-sized implementation and its automated
verification are complete, but before staging it for publication or declaring
it ready to merge. Earlier narrow reviews do not replace a final integration
review when several changes combine into one feature.

### Reviewer Count

- Use one fresh-context, read-only reviewer for a normal PR-sized change.
- Use two reviewers with distinct specialties when work materially changes
  financial calculations, authentication, authorization, privacy, payments,
  database migrations, external integrations, exports, or foundational
  architecture.
- Add an experience and accessibility reviewer when a change has a substantial
  user-interface surface.
- Avoid repeated general reviews that do not add a distinct perspective.

Useful Accounting review specialties include:

- **Technical and data:** correctness, failure modes, financial calculations,
  exact quantities, migrations, tests, runtime behavior, and maintainability.
- **Security and privacy:** wallet authentication, permissions, secrets,
  private financial data, payments, external calls, and trust boundaries.
- **Experience and accessibility:** member/admin behavior, responsive layout,
  keyboard behavior, loading and error states, and clarity of financial
  information.

### Review Procedure

1. Finish implementation and run the agreed checks.
2. Freeze implementation edits while reviewers inspect the work.
3. Give reviewers the approved goal, acceptance criteria, non-goals, relevant
   repository guidance, and the complete diff from the intended baseline.
4. Keep reviewers read-only. They report findings but do not edit files,
   create commits, broaden scope, or publish anything.
5. Require evidence-based findings with severity, file and line references,
   the violated contract or risk, and a concise correction direction.
6. Classify findings as:
   - **P0:** catastrophic or unsafe; blocks acceptance immediately.
   - **P1:** material correctness, security, privacy, or data-loss issue;
     blocks merge.
   - **P2:** important maintainability, testing, accessibility, operational,
     or scope issue; normally fix before merge.
   - **P3:** minor improvement that may be fixed now or deliberately deferred.
7. Evaluate every finding rather than accepting it automatically.
8. Fix valid findings, rerun affected verification, and request focused
   re-review for material changes or disputed findings.
9. Present the final findings, fixes, deferred items, and verification evidence
   to the user. The user remains the merge authority.

When delegated reviewers are unavailable or not authorized, perform a
separate fresh-context review pass and disclose that the review was not
independently delegated.

Independent review supplements rather than replaces automated tests, runtime
verification, privacy and security checks, and user acceptance.

## Review and Closeout

Before asking to publish work:

1. Run the agreed verification.
2. Complete meaningful browser or manual QA.
3. Review correctness, regressions, accessibility, and maintainability.
4. Review privacy and security:
   - confirm secret files remain ignored;
   - confirm the diff contains no credentials, private URLs, real financial
     records, or internal-only notes;
   - confirm public UI and documentation expose only intended information;
   - confirm analytics, uploads, authentication, storage, payments, and
     external calls are intentional.
5. Complete the proportional independent-review gate.
6. Summarize what changed and any deviation from the agreed approach.
7. State exactly which checks passed and any that were not run.
8. List remaining work, deferred findings, migration or deployment notes, and
   manual-QA status.
9. Wait for explicit approval before staging, committing, pushing, or creating
   or updating a PR.

Before opening or updating a PR, or responding to PR review feedback, follow
`docs/pr-review-workflow.md`. Before publishing a release, follow
`docs/tagging-workflow.md`.
