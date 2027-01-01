export interface Level {
  /** Stock across all places, in thousandths. */
  total: number;
  minimum: number | null;
}

export interface Situation {
  before: Level;
  after: Level;
  /** The product's entry on the shopping list, if it has one. */
  open: { origin: 'automatic' | 'manual'; quantity: number } | null;
  /** Something was just ticked off as bought. */
  bought?: boolean;
}

export type Decision = { kind: 'add' | 'update'; quantity: number } | { kind: 'remove' } | null;

const below = ({ total, minimum }: Level) => minimum !== null && total < minimum;

/** What the shopping list needs after a change. Entries a person wrote are never touched. */
export function decide({ before, after, open, bought }: Situation): Decision {
  if (!below(after)) return open?.origin === 'automatic' ? { kind: 'remove' } : null;
  const missing = after.minimum! - after.total;
  if (open) {
    return open.origin === 'automatic' && open.quantity !== missing ? { kind: 'update', quantity: missing } : null;
  }
  // Only when it newly became short: an entry someone removed stays removed.
  const news = !below(before) || before.minimum !== after.minimum || bought;
  return news ? { kind: 'add', quantity: missing } : null;
}
