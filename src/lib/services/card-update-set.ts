export type CardUpdateFields = Partial<{
  title: string;
  description: string | null;
  dueAt: Date | null;
  isArchived: boolean;
}>;

/** Build the exact object passed to Drizzle's cards.update(...).set(...).
 * Presence checks are intentional: null clears nullable columns, while an
 * omitted field remains untouched by the SQL UPDATE.
 */
export function buildCardUpdateSet(patch: CardUpdateFields, version: number, now = new Date()) {
  const update: CardUpdateFields & { updatedAt: Date; version: number } = {
    updatedAt: now,
    version
  };
  if (Object.prototype.hasOwnProperty.call(patch, "title")) update.title = patch.title;
  if (Object.prototype.hasOwnProperty.call(patch, "description")) update.description = patch.description;
  if (Object.prototype.hasOwnProperty.call(patch, "dueAt")) update.dueAt = patch.dueAt;
  if (Object.prototype.hasOwnProperty.call(patch, "isArchived")) update.isArchived = patch.isArchived;
  return update;
}
