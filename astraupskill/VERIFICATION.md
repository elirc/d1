# Verification and limits

Start in the project root with Node.js and npm installed. The recorded environment used Node 22.16.0 and Next 14.2.30. Install the locked dependencies, then run the finite checks below. The synthetic connection string satisfies module configuration; these commands do not start PostgreSQL or connect a browser to the application.

```powershell
# Windows PowerShell
npm ci
$env:DATABASE_URL = "postgresql://test:test@127.0.0.1:65432/unused"
npm test
npm run typecheck
npm run lint
npm run build
```

```bash
# macOS / Linux
npm ci
export DATABASE_URL="postgresql://test:test@127.0.0.1:65432/unused"
npm test
npm run typecheck
npm run lint
npm run build
```

Node 22.x is required (`engines` allows >= 20.11, but the recorded runs and the
`--import tsx` test invocation were exercised on 22.16.0). `npm test` takes
around 80 seconds, most of it TypeScript transpilation on first import - it has
not hung.

The build now compiles the application without automatically running database generation or migration. Those operations are separate package scripts. The supported `next.config.mjs` is selected by this Next version; `next.config.ts` is inert (TypeScript config support arrived in Next 15) and now carries a `// NOT USED` banner so it cannot be edited by mistake. The dead `"seed": "tsx prisma/seed.ts"` script has also been removed from `package.json`: this project has no `prisma/` directory and uses Drizzle (`npm run db:generate` / `npm run db:migrate`). Tailwind 4 loads its PostCSS plugin and explicitly imports the existing theme configuration. The generated stylesheet was inspected for the custom accent color and soft shadow classes. That establishes stylesheet generation, not visual correctness in a browser.

There are twelve finite Node tests. The four in [socket-actions.test.ts](../tests/socket-actions.test.ts) use a FakeSocket and injected service functions. They establish authorization before room joins, preservation of a prior room after denied access, heartbeat membership checks, leave/disconnect cleanup calls, strict update payload validation, and omission versus explicit null handling. The fourth test verifies the exact object built for Drizzle's `.set` argument. It does not execute SQL. The eight move tests use an in-memory `FakeCardRepository` and `resolveMoveInsertionPoint`, the pure board-scoping decision extracted out of `moveCard`; they prove the rule, not the SQL around it. The asynchronous-error examples in the solutions chapter remain proposed extensions and are not counted.

Read the JSON command records under `evidence/`. Each record names a `log` file (for example `"log": "root-test-01.log"`), but the `.log` files were not committed to this repository - only the JSON records are present - so the exit codes and timestamps are what you can inspect. Exit zero for a build means compilation, static generation and build tracing completed. It does not prove the custom server started, a real socket handshake authenticated, a database row committed, or an outbox message was delivered. Lint may report warnings while still returning zero; inspect them before claiming a warning-free project. The final machine-readable results identify the authoritative check labels.

Database integration remains the main next learning step. Create an isolated test database, perform an update followed by a deliberately failing audit insert, and assert that the transaction commits neither operation. Race two board changes and verify that the atomic SQL version increment allocates distinct versions. `appendBoardEvent` accepts either a transaction or the shared database executor: archive, restore, template and role paths still call it outside an enclosing transaction. They are not claimed to have full transactional atomicity.

Authentication still trusts demo headers and a fallback user. Presence is process-local; concurrent joins, revoked membership after a join, multiple tabs sharing one member, and distributed cleanup need additional integration coverage. Empty patches can still increment versions. Existing optimistic drag ordering and non-text filter behavior also remain separate exercises. The course explains these limits so you can distinguish a useful tested improvement from a complete production system.

## Final recorded checks

The [four-test run](evidence/root-test-01.json) (recorded 2026-09-12, before the eight move-position tests existed), [final lint run](evidence/root-lint-02.json), and [final production build](evidence/root-build-05.json) all returned zero; `evidence/results.json` still says `"tests": 4` because it predates the review-fix pass below. The final build includes the keyboard repair in `Card.tsx`: sortable attributes remain, the card has button semantics and a tab stop, and Enter/Space activate it unless the drag handler consumed the key. Compilation establishes that these event types fit the component; keyboard interaction still needs a browser check. The [CSS inspection](evidence/css-inspection.json) confirms the custom theme classes in the generated stylesheet. The [results summary](evidence/results.json) identifies these authoritative checks; earlier build failures are historical setup evidence.

## Dependency change you will see in a diff

This delivery bumped `drizzle-orm` from `^0.40.2` to `^0.45.2` and added
`package-lock.json`. If you are diffing against an older clone, that minor
bump is part of the delivery, not drift. Use `npm ci` so you get the locked
versions rather than whatever `^` resolves to today.

## Re-verified by the review-fix pass (2026-09-17, Node 22.16.0)

- `npm test` -> `# tests 12 / # pass 12 / # fail 0` (4 socket tests unchanged, 8 new move-position tests)
- `npm run typecheck` -> exit 0, no output
- `npm run lint` -> exit 0; 22 pre-existing `no-explicit-any` **warnings** in `tests/socket-actions.test.ts`, 0 errors. Warnings are not failures here, which is exactly why this file tells you to read them rather than trusting the exit code.
- `npm run build` was **not** re-run in this pass; the recorded `evidence/root-build-05.json` still describes the delivered build, and the changes since then are confined to `src/lib/services/card-move-position.ts`, `board-service.ts`, `socket/actions.ts`, `package.json` scripts and `next.config.ts` comments - all covered by the typecheck above.

## Status note (2026-10-06, documentation pass)

Nothing was re-run in this pass: the clone used for the documentation review has no `node_modules`, and installs were out of scope. What was re-checked by reading and counting: the two test files contain 4 + 8 = 12 `test(...)` calls, matching the 2026-09-17 count above; `package.json` `scripts.test` lists both files; every `file:line` cite added to chapters 04-07 was checked against the source. The two failure-lab predictions in chapter 04 that touch pure helpers (labs 1 and 3) were confirmed by running the shipped test bodies against mutated copies of `card-update-set.ts` and `card-move-position.ts` with Node 22.16 type stripping; that run corrected both predictions. Lab 2 (authorization order) was not executed.
