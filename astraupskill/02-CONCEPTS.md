# 02: four boundaries that must agree

**Identity** answers who is making the request. The socket registration accepts an identity function, and server.ts supplies the handshake-header adapter; the test supplies `{ id: "user-1", name: "Maya", email: "maya@example.test", avatarUrl: null }`. That fixture is a test identity, not a production login mechanism. **Authorization** answers whether that identity can view or edit a board. `loadBoardSnapshot` is the injected authorization/read boundary used by the socket test. **Transport membership** answers whether this socket has successfully joined a room. The `joinedBoards` set is the local record used by heartbeat, leave, and disconnect. **Persistence** answers what rows and events are written; it belongs in the service and Drizzle transaction.

The four states must not be collapsed. Calling `socket.join` before authorization creates a protected-room leak even if the later service call fails. Calling `touchPresence` from heartbeat without checking `joinedBoards` lets an arbitrary client create presence for an unknown board. A failed replacement join must leave the old room and its presence intact. On disconnect, every successfully joined board is cleaned, including a board that was rejoined after a leave.

Partial updates have a separate semantic trap. JavaScript `patch.dueAt ?? undefined` treats `null` as omission. SQL then keeps the old date, while a broadcast might say it was cleared. `buildCardUpdateSet` uses `hasOwnProperty`: `{title:"New"}` produces no `dueAt` key, while `{dueAt:null}` produces `dueAt: null`. The socket schema permits a nullable ISO datetime and rejects unknown fields, and converts a valid string to a `Date` before calling the service.

Versioning is a concurrency contract, not a claim that a mock is a database. The card update still compares the expected card version. Board event allocation uses a transaction update returning the incremented value, so two transactions do not both select the same old board version. The tests do not exercise a live PostgreSQL lock or serialization failure. The honest claim is that the code now keeps the version read and write on the transaction connection and that the unit boundary preserves patch semantics.

## Reading the transaction type

`src/lib/services/board-service.ts:20` declares:

~~~ts
type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
~~~

Read it from the inside out, one step at a time:

1. `typeof db.transaction` - the type of the `transaction` method, roughly
   `(callback) => Promise<T>`.
2. `Parameters<...>` - a built-in that turns a function type into a tuple of
   its parameter types. So this is `[callback]`.
3. `[0]` - take the first element: the callback type, roughly `(tx) => ...`.
4. `Parameters<...>` again - the callback's parameter tuple, `[tx]`.
5. `[0]` again - the `tx` value itself.

In one sentence: *"whatever type Drizzle hands the callback in
`db.transaction(async (tx) => ...)`, call that `DbTransaction`."* You could
import a named type from the ORM instead, but this idiom cannot go stale: if a
Drizzle upgrade changes the transaction handle, this type follows it and the
compiler tells you where.

Why it matters beyond syntax: functions that accept `DbTransaction | typeof db`
can be called *either* inside a transaction or standalone. That flexibility is
exactly why `appendBoardEvent` had a bug - it was being called with `db` in
paths that should have passed `tx`. Five call sites still pass `db` today (archive, restore, template create/apply, role change - see exercise 7 in [05](05-PRACTICE.md)). When you see this union in a signature,
ask at every call site which one is being passed.

## Presence checks must be uniform

`card:update` now uses the same presence test for every field:

~~~ts
if (Object.prototype.hasOwnProperty.call(rawPatch, "title")) patch.title = rawPatch.title;
if (Object.prototype.hasOwnProperty.call(rawPatch, "description")) {
  patch.description = rawPatch.description ?? null;
}
if (Object.prototype.hasOwnProperty.call(rawPatch, "dueAt")) {
  patch.dueAt = rawPatch.dueAt === null || rawPatch.dueAt === undefined ? null : new Date(rawPatch.dueAt);
}
~~~

An earlier version tested `rawPatch.description !== undefined` for description
and `hasOwnProperty` for `dueAt`. Over JSON transport the two are equivalent,
because JSON has no `undefined` - but the chapter's whole thesis is
"omitted is not null", and a file that tests presence two different ways
invites the next developer to pick the wrong one. Same rule, same expression,
every field.
