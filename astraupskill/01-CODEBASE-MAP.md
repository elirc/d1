# 01: map the request to storage

D1 has two entry paths. A browser Socket.IO client reaches `src/lib/socket/actions.ts`, where `registerBoardSocket` attaches `board:join`, `board:leave`, `board:heartbeat`, `board:move-card`, `card:update`, and other handlers. The handler obtains a session user, validates the event envelope, invokes a service dependency, and emits a state or error event. Socket room membership is transport state; it does not itself prove authorization. `board:join` therefore calls `loadBoardSnapshot` before `socket.join("board:" + boardId)` and before `touchPresence`.

The mutation path is in `src/lib/services/board-service.ts`. `moveCard` checks the source card and destination column under the same board, then computes a LexoRank and records a board event. `updateCardDetails` reads the current card version, checks the caller role and expected version, updates only supplied columns, and appends an event. `appendBoardEvent` accepts a transaction or database executor; updateCardDetails passes its transaction and increments `boards.version` with `UPDATE ... version + 1 RETURNING version`; it then inserts the event and any outbox rows through that transaction.

The important files are the socket action module, board service, database schema, membership/permission helpers, and `tests/socket-actions.test.ts`. The test imports the real registration function and injects only its service dependencies. A `FakeSocket` implements `on`, `join`, `leave`, `emit`, `to`, and `trigger`, so the test can prove call ordering. It never imports a live database URL beyond a dummy value required to construct the module. The files in `snapshots/` are byte-for-byte copies of each source file as it was **before** this repair; use them to compare the course's claims against the code, and to restore a file after the failure lab in chapter 04.

When debugging, start at the event name, then inspect the validation branch, dependency call, room operation, and emitted event. Do not infer that a successful `board:joined` means a database write happened. Conversely, a service result does not imply a socket room was joined. Keeping those boundaries visible prevents a test double from accidentally proving a different module than the one the application imports.

## Where each rule lives

| Rule | File | Function |
|---|---|---|
| A socket may join a board room only after the board loads for this user | `src/lib/socket/actions.ts` | `board:join` handler |
| An omitted patch field is not a null patch field | `src/lib/services/card-update-set.ts` | `buildCardUpdateSet` |
| A move neighbor must belong to the destination column of the destination board | `src/lib/services/card-move-position.ts` | `resolveMoveInsertionPoint` |
| Board event versions are allocated atomically inside the transaction | `src/lib/services/board-service.ts` | `appendBoardEvent` |
| Card ordering is a string rank, not an integer index | `src/lib/lexorank/index.ts` | `rankBetween` |
