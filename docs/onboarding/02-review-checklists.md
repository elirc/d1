# Code Review Checklists

Use these checklists as a practical review habit. They are written for this codebase and reusable in similar modern web apps with realtime + persistence.

## Business Logic / Services

What to look for
- Clear ownership of operations (create/update/move/archive).
- Transaction boundaries around related writes.
- Permission checks at the start of commands.
- Versioning and conflict behavior.

Common failure modes
- Missing checks for business rules and role requirements.
- Incomplete rollback behavior when multi-step updates depend on each other.
- Silent failures when `expectedVersion` is missing or mismatched.

Good questions
- “What invariants does this operation guarantee if two users do it at the same time?”
- “What state is partially updated if one write fails?”
- “What event/audit record is produced for every state change?”

Subtle bugs to spot
- Updating version without using the new value consistently across payloads.
- Forgetting soft-delete/archived states when listing or moving entities.

## API Routes / Controllers

What to look for
- Minimal business logic in routes.
- Consistent auth/session handling.
- Explicit input validation and shape checks.
- Correct status codes and error payloads.

Common failure modes
- Swallowing service errors with misleading responses.
- Assuming auth exists without fallback behavior.
- Not returning up-to-date shapes expected by the client.

Good questions
- “Does this route expose any internal error details?”
- “Can client and socket paths diverge in response behavior?”
- “Are list/get endpoints paginated or guarded against large reads?”

Subtle bugs to spot
- Forgetting `await` on async calls while still returning a success response.
- Inconsistent response for empty vs missing data cases.

## Database Schema and Persistence

What to look for
- Stable IDs and foreign key constraints.
- Index assumptions implied by query patterns.
- Enum/value ranges for typed role/event values.
- Nullability and defaults that support migration safety.

Common failure modes
- Storing mutable ordering keys as free-form strings without safeguards.
- Missing `ON DELETE` behavior for dependent rows.
- Inconsistent archived/deleted flags across related queries.

Good questions
- “Which reads rely on implicit defaults?”
- “Does this schema support the required audit and replay behavior?”
- “Could any query become expensive as cards/columns grow?”

Subtle bugs to spot
- Order-by using text fields without clear ranking invariants.
- Missing timestamps for important mutations.

## Frontend State and UI Behavior

What to look for
- Source of truth and optimistic updates alignment.
- Controlled inputs and derived values.
- Presence/state subscriptions lifecycle cleanup.
- Conflict and loading states visibility.

Common failure modes
- Optimistic state diverging from server state after conflicts.
- Forgetting to clear heartbeat/poll intervals on unmount.
- Directly mutating arrays/objects before applying immutable updates.

Good questions
- “What path updates the local state first: optimistic, server patch, or event stream?”
- “How does the UI recover after a conflict without losing local intent?”
- “Are remote events idempotent?”

Subtle bugs to spot
- Using stale closures for socket handlers.
- Filtering views without preserving base model invariants.

## Async Code / Concurrency / Race Conditions

What to look for
- Version and stale-check checks.
- Retry strategy and backoff boundaries.
- Handling partially completed multi-step async sequences.

Common failure modes
- Reordering operations due to missing awaits.
- Double-apply of optimistic updates on event replay.
- Not clearing overlapping timer loops.

Good questions
- “Which race condition is this code guarding against?”
- “What happens if two commands arrive for the same card in <1 ms?”
- “Is eventual consistency explicit or accidental?”

Subtle bugs to spot
- Conflict errors not surfaced to users.
- Event ordering assumptions in socket callbacks.

## Auth / Permissions / Security-Sensitive Paths

What to look for
- Role checks near mutation boundaries.
- Session source and trust boundaries.
- No authorization in client-only handlers.

Common failure modes
- Assuming UI role checks are enough.
- Accepting header-based identity without validating transport/source.
- Missing deny paths for unknown users.

Good questions
- “Can a viewer execute mutation through socket path even if UI hides controls?”
- “What is the behavior when identity data is partially missing?”
- “Do role checks cover all mutation endpoints?”

Subtle bugs to spot
- Fallback user creation paths that accidentally grant broad access.
- Inconsistent role enforcement across API and socket paths.

## Realtime or Event-Driven Code

What to look for
- Event contract stability (`type`, identifiers, versions).
- Room scoping and selective broadcasting.
- Failure handling for emit/ack flows.

Common failure modes
- Broadcasting events that do not include enough fields for deterministic local application.
- Missing version updates to client trackers.
- Heartbeat loops leaking or never ending.

Good questions
- “Can a client recover if it missed events?”
- “Is event application pure and order-safe?”
- “How do we avoid replaying duplicate events?”

Subtle bugs to spot
- Applying events to derived state instead of canonical base state.
- Emitting local ack even after service failure (or vice versa).

## Error Handling and Observability

What to look for
- Typed errors or clear class-based separation.
- Logging for unexpected branches.
- Retry counters and last-error tracking.

Common failure modes
- Catching and ignoring meaningful errors.
- Overly generic messages for users while losing operational context.

Good questions
- “Which paths can fail without showing recovery instructions?”
- “Do retries have upper bounds and delays?”

Subtle bugs to spot
- Swallowing conflict errors and failing to refresh state.
- Not incrementing attempts for all failure modes.

## Types, Contracts, and Validation

What to look for
- Shared type definitions for payloads and socket events.
- Validation at boundary before service calls.
- Consistency between API response shape and client assumptions.

Common failure modes
- Event payload drift across producer/consumer files.
- Overly permissive payload `any` usage.
- Unvalidated date parsing and timezone assumptions.

Good questions
- “What is the single source of truth for event and response types?”
- “Where does parsing happen for stringified `Date`s?”
- “What happens with unknown fields?”

Subtle bugs to spot
- Using `as` casts to bypass validation at critical boundaries.
- Assuming a payload exists for every optional event branch.

## Tests and Missing Coverage

What to look for
- Conflict branches and unauthorized branches should be tested.
- Realtime event path plus API fallback coverage.
- Webhook/outbox failure and backoff behavior.

Common failure modes
- Testing only happy path.
- Missing multi-user collision scenarios.
- Not simulating race conditions in move/apply logic.

Good questions
- “Do tests prove optimistic + server reconciliation stays consistent?”
- “What tests cover stale version errors?”
- “Can we reproduce stale socket state with reconnect in tests?”

