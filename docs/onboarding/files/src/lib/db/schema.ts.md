# `src/lib/db/schema.ts`

## What This File Is For
This file defines the database schema: core entities, enums, relationships, and event/audit storage.

## Why This File Matters
Almost all business behavior depends on these tables and constraints. Understanding these types is key to understanding permissions, ordering, versioning, and audit guarantees.

## Key Exports / Main Units
- `boards`, `columns`, `cards`, `boardMembers`, `boardEvents`, `outbox`, `webhookSubscriptions`, `boardTemplates`, plus ancillary tables like comments and attachments.
- Enums: `boardRole`, `cardEventType`.
- Drizzle relation helpers: `boardsRelations`, `cardsRelations`, etc.

## How It Works
- Defines normalized tables with UUID PKs and timestamps (`created_at`, `updated_at`).
- Uses enums for role and event typing.
- Tracks versioning fields:
  - `boards.version`
  - `cards.version`
- Uses event and outbox tables to persist an append-only action history and webhook work queue.
- Adds relation metadata so service and queries can reason about joins in a typed way.

## How It Connects To Other Files
- Imported by `src/lib/db/index.ts` for ORM binding.
- Queried and updated by `src/lib/services/board-service.ts`.
- Consumed by socket handlers for mutation and event data retrieval.
- Supports audit consumers via outbox dispatch.

## Important Design Choices
- Keeping event type values in `cardEventType` constrains event semantics at storage level.
- `boardMembers` uses `(boardId, userId)` composite primary key, naturally enforcing one role per user per board.
- Soft archive (`cards.isArchived`) retains data history instead of hard deletes.
- Order keys are `varchar` strings to support fractional ranking style ordering.

## Things A Junior Dev Should Notice
- Event payload is JSONB, which is flexible but requires validation discipline at write/read edges.
- Some tables (labels, comments, checklist, attachments) are defined even if UI coverage is partial.
- `outbox` rows are mutable by delivery status and retry metadata.

## Code Review Lens
- Correctness risks: over-trusting JSON payload shape when reconstructing events.
- Edge cases: cascading deletes + archived data may erase audit context unexpectedly if referenced fields are null.
- Performance: ordering and filter-heavy queries should be watched as board/card counts grow.
- Data integrity: FK `onDelete` settings determine cleanup behavior and can cause hidden data loss.

## Common Change Scenarios
- Add a new domain event type
  - Update enum + any switch handling logic in services/clients first.
- Add column for WIP limit history
  - Ensure existing order operations tolerate missing values.
- Add new entity (checklist item owner, due date fields)
  - Add migration and update board aggregate shaping logic.

## Suggested Exercises
- Map each board operation in `board-service.ts` to the tables it writes.
- Add a migration plan for introducing a nullable `dueAt` index for due-date views.
- Propose a constraint to prevent duplicate card titles per column and review side effects.

## Observed Facts vs Inference
- Observed from code: core tables include cards/columns/boards/events/outbox plus support tables for richer collaboration.
- Inference / likely intent: current schema favors extensibility and auditability over strict normalized minimization.

