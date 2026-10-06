# `src/lib/outbox/dispatcher.ts`

## What This File Is For
This file implements periodic delivery of webhook-like outbox items stored in the database.

## Why This File Matters
It demonstrates a common reliability pattern: write intent and event data in the same transaction, then deliver side effects asynchronously with retries.

## Key Exports / Main Units
- `dispatchOutboxEvents(options)`
  - Loads undelivered outbox rows due for retry and attempts HTTP POST delivery.
- Internal retry policy:
  - exponential backoff-like step: `(attempts + 1) * 30s`, capped at 10 minutes.

## How It Works
- Selects pending rows where `deliveredAt` is null and `nextAttemptAt <= now`, with optional batch size.
- For each row:
  - attempts POST to `targetUrl` with JSON `{ id, payload }`.
  - on success: marks `deliveredAt`, increments attempts, clears `lastError`.
- On failure:
  - increments attempts,
  - schedules `nextAttemptAt`,
  - stores `lastError`.
- Called on interval in `server.ts`.

## How It Connects To Other Files
- Rows are written by `appendBoardEvent` in `src/lib/services/board-service.ts`.
- Runs in the same process from `server.ts`.
- Uses schema `outbox` table and DB client.

## Important Design Choices
- Polling loop with bounded batch to avoid unbounded work spikes.
- Simple retry state inside DB row allows crash-safe continuation.
- No dead-letter queue; permanent failures remain retried indefinitely until successful or manual fix.

## Things A Junior Dev Should Notice
- Delivery is at-least-once; receivers should be idempotent.
- No signature/HMAC in webhook calls yet, so trust assumptions are low.
- A transient network issue can delay all webhook fan-out to a board until retries progress.

## Code Review Lens
- Correctness risks: non-2xx responses are treated as failures (lines 32-34), but there is no request timeout, so one hanging endpoint stalls the rest of the batch; and the select (lines 13-17) takes no row lock, so two server processes can deliver the same row.
- Edge cases: `nextAttemptAt` can shift aggressively for high attempt counts due to cap behavior.
- Security: POST body includes event payload directly; target URL trust model is implicit.
- Maintainability: backoff policy is hardcoded and not configurable per board/subscription.
- Observability: no structured logs for per-call duration/failures.

## Common Change Scenarios
- Add per-subscription delivery attempts cap
  - Add terminal failure state and alerting.
- Add signed webhooks
  - Add secret headers and payload verification docs.
- Introduce parallel workers
  - Guard against duplicate delivery and keep idempotency keys.

## Suggested Exercises
- Add a timeout and cancellation policy for `fetch`.
- Simulate 5xx failures and verify `nextAttemptAt` grows with attempts.
- Add a small metric count in logs: pending size, success count, and failures per minute.
- Prove whether the current policy is at-least-once and not exactly-once.

## Observed Facts vs Inference
- Observed from code: no max retries or dead-letter state exists in this module.
- Inference / likely intent: reliability is intentionally simple first pass; reliability hardening is expected next.

