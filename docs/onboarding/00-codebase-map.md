# Codebase Map

This project is a real-time collaborative Kanban-style board app built on Next.js App Router with Socket.IO and PostgreSQL. The codebase is structured as a small service-oriented frontend/backend monolith:

UI renders and handles user interaction.
Server routes and Socket.IO handlers receive requests/events.
Service modules enforce domain behavior and permissions.
Database schemas define shared contracts between persistence and business logic.
Background jobs handle async side effects (webhook/outbox dispatch).

## Major Architectural Layers

## UI Layer

- `src/app/...` and `src/components/...` define page entry points and board interactions.
- State orchestration for optimistic updates and presence lives in `BoardSurface` and `useBoardSocket`.

## API and Realtime Boundary

- HTTP API routes (for board snapshots and audit queries) are in `src/app/api/...`.
- Long-lived realtime coordination is in `src/lib/socket/actions.ts`.
- Both currently assume a session-like auth model built via request headers and DB user lookup.

## Domain and Integration Layer

- `src/lib/services/board-service.ts` contains the main command/invariant logic: create cards, move cards, update details, archive/restore, role changes, and event emission.
- `src/lib/outbox/dispatcher.ts` persists webhook work items and retries on failures.
- `src/lib/presence/manager.ts` handles in-memory collaborative presence.

## Persistence Layer

- `src/lib/db/index.ts` creates the Drizzle DB client.
- `src/lib/db/schema.ts` defines entities, enums, relationships, and event history.

## Runtime Boundaries

1. Browser client sends drag or edit intents through the socket hook.
2. Socket handlers run checks, mutate data through services, and broadcast board events.
3. Services write domain state and append audit/outbox records.
4. Clients receive board events and apply local state transitions, sometimes optimistically.
5. Background interval sends outbox records to external webhook targets.

## Directory Responsibilities

- `src/app`: route-level entry points (page load and API endpoints).
- `src/components`: page and board UI primitives.
- `src/hooks`: client-side orchestration (realtime subscriptions and command history).
- `src/lib/services`: core domain operations and permission gates.
- `src/lib/db`: schema + drizzle adapter wiring.
- `src/lib/presence`, `src/lib/socket`: collaboration runtime.
- `src/lib/outbox`: async webhook dispatch loop.

## How Data Flows Through the App

- Read path: page/API call → service read (`loadBoardSnapshot`) → DB query → response object.
- Mutation path: UI action → socket event → service mutation in transaction → event version bump + outbox insert → broadcast.
- Reconciliation path: reconnect or stale client version → list audit log → apply event deltas.
- Presence path: periodic heartbeat updates → presence manager state → room broadcast.

## Key Concepts and Invariants

- Board state versioning is used for optimistic concurrency.
- Card state includes per-card `version` and board-level `version`.
- Every mutating operation ideally produces an audit event.
- Outbox records represent deliverable side effects to external targets.
- Presence is session-like and ephemeral (in-memory).

## Where a Junior Dev Should Be Careful

- Mixing optimistic UI updates with server version checks can mask conflicts.
- Events and API responses may not include every computed field; keep UI transformations explicit.
- Permission checks happen at service entry points and should never be assumed complete from UI-only gating.
- Presence and heartbeat timing are easy to drift from actual connection behavior.

## Big Picture Risks / Complexity Hotspots

- Concurrency around drag-and-drop ordering can become difficult to reason about.
- Conflict handling depends on version comparisons; stale-state paths must be robust.
- In-memory presence can desync on process restarts or distributed deployments.
- Webhook dispatch retries need clear error visibility and rate handling.
- Gaps between API and Socket event payload shapes can become a source of client/server mismatch.

