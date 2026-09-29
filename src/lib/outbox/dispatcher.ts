import { and, eq, lte, isNull } from "drizzle-orm";
import { db } from "../db";
import { outbox } from "../db/schema";

type DispatchOptions = {
  batchSize?: number;
};

export async function dispatchOutboxEvents(options: DispatchOptions = {}) {
  const batchSize = options.batchSize ?? Number(process.env.OUTBOX_DISPATCH_BATCH ?? 50);
  const now = new Date();

  const pending = await db
    .select()
    .from(outbox)
    .where(and(isNull(outbox.deliveredAt), lte(outbox.nextAttemptAt, now)))
    .limit(batchSize);

  for (const item of pending) {
    try {
      const response = await fetch(item.targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          id: item.id,
          payload: item.payload
        })
      });

      if (!response.ok) {
        throw new Error(`webhook failed with ${response.status}`);
      }

      await db
        .update(outbox)
        .set({
          deliveredAt: new Date(),
          attempts: item.attempts + 1,
          lastError: null
        })
        .where(eq(outbox.id, item.id));
    } catch (error) {
      const nextAttemptAt = new Date(Date.now() + Math.min((item.attempts + 1) * 30_000, 10 * 60_000));
      await db
        .update(outbox)
        .set({
          attempts: item.attempts + 1,
          nextAttemptAt,
          lastError: error instanceof Error ? error.message : "Unknown webhook error"
        })
        .where(eq(outbox.id, item.id));
    }
  }
}
