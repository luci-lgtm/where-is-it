// What the assistant understood, shown for checking, and the actions that save it once confirmed.
import type { Product, Snapshot, StockEntry, Unit } from './actions.ts';
import { normalise, similarNames } from './search.ts';

export const DEFAULT_MODEL = 'qwen3:8b';

/** The only actions that may be saved as coming from the assistant, see contracts/actions.md. */
export const ASSISTANT_ACTIONS: ReadonlySet<string> = new Set([
  'product.create',
  'product.delete',
  'stock.add',
  'stock.adjust',
  'stock.set',
  'stock.set_expiry',
  'stock.move',
  'shopping.add',
  'shopping.tick',
]);

export type ProposalKind = 'add' | 'use' | 'set' | 'move' | 'set_expiry' | 'buy' | 'bought' | 'delete';
/** These may name a product that does not exist yet. */
const CREATES: ReadonlySet<ProposalKind> = new Set(['add', 'buy', 'bought']);
export const canCreate = (kind: ProposalKind) => CREATES.has(kind);
/** These change something already in stock. */
export const needsEntry = (kind: ProposalKind) =>
  kind === 'use' || kind === 'set' || kind === 'move' || kind === 'set_expiry';
export const needsPlace = (kind: ProposalKind) => kind === 'add' || kind === 'bought' || kind === 'move';
export const needsQuantity = (kind: ProposalKind) => kind !== 'move' && kind !== 'set_expiry' && kind !== 'delete';

export interface Proposal {
  kind: ProposalKind;
  /** The existing product, or null for a new one or one still to be chosen. */
  product_id: number | null;
  /** The name as understood. */
  name: string;
  /** Existing products the name may mean. The person picks one, or says it is new. */
  product_choices: number[];
  is_new: boolean;
  unit: Unit;
  is_food: boolean;
  /** Thousandths. */
  quantity: number;
  place_id: number | null;
  /** Places the name may mean. */
  place_choices: number[];
  entry_id: number | null;
  expires_on: string | null;
  /** Something the person should look at. */
  note: string | null;
}

export interface AssistantStatus {
  /** The language model answers and the chosen model is installed. */
  ready: boolean;
  model: string;
  models: string[];
}

/** A product's stock, the one that expires first on top. */
export const entriesOf = (stock: StockEntry[], productId: number | null) =>
  stock
    .filter((entry) => entry.product_id === productId)
    .sort((a, b) => (a.expires_on ?? '9999').localeCompare(b.expires_on ?? '9999') || a.id - b.id);

/** Existing products a new name could be confused with. */
export const confusable = (proposal: Proposal, products: Product[]): Product[] =>
  products.filter(
    (p) => proposal.product_choices.includes(p.id) || similarNames(proposal.name, [p]).length > 0,
  );

/** What is still missing before this can be saved, or null. */
export function missing(proposal: Proposal, data: Pick<Snapshot, 'products' | 'stock'>): string | null {
  if (proposal.product_id === null) {
    if (!canCreate(proposal.kind)) return 'Choose the item';
    if (!proposal.name.trim()) return 'Write a name';
    if (!proposal.is_new && confusable(proposal, data.products).length) return 'Choose the item, or create a new one';
  }
  if (needsEntry(proposal.kind) && proposal.entry_id === null) return 'It is not in stock';
  if (needsPlace(proposal.kind) && proposal.place_id === null) return 'Choose a place';
  if (needsQuantity(proposal.kind) && !(proposal.quantity > 0)) return 'Write a quantity';
  return null;
}

/** A count is what is left after the other changes in the same note; deleting comes last. */
const turn = (kind: ProposalKind) => (kind === 'delete' ? 2 : kind === 'set' ? 1 : 0);

/** The actions for everything confirmed, to be sent together. */
export function proposalActions(proposals: Proposal[], data: Pick<Snapshot, 'shopping'>): object[] {
  const actions: object[] = [];
  const created = new Map<string, string>();
  const ticked = new Set<number>();

  function productOf(proposal: Proposal): number | string {
    if (proposal.product_id !== null) return proposal.product_id;
    const key = normalise(proposal.name);
    const earlier = created.get(key);
    if (earlier) return earlier;
    const { name, unit, is_food, is_new } = proposal;
    actions.push({ type: 'product.create', name, unit, is_food, allow_similar: is_new });
    const reference = `$${actions.length - 1}`;
    created.set(key, reference);
    return reference;
  }

  for (const proposal of proposals.toSorted((a, b) => turn(a.kind) - turn(b.kind))) {
    const { kind, entry_id, place_id, quantity, expires_on } = proposal;
    if (kind === 'use') actions.push({ type: 'stock.adjust', entry_id, difference: -quantity });
    else if (kind === 'set') actions.push({ type: 'stock.set', entry_id, quantity });
    else if (kind === 'delete') actions.push({ type: 'product.delete', id: proposal.product_id });
    else if (kind === 'move') actions.push({ type: 'stock.move', entry_ids: [entry_id], place_id });
    else if (kind === 'set_expiry') actions.push({ type: 'stock.set_expiry', entry_id, expires_on });
    else {
      const product_id = productOf(proposal);
      const wanted = data.shopping.find((s) => s.product_id === product_id && !s.ticked_at && !ticked.has(s.id));
      if (kind === 'buy') actions.push({ type: 'shopping.add', product_id, quantity });
      else if (kind === 'bought' && wanted) {
        ticked.add(wanted.id);
        actions.push({ type: 'shopping.tick', id: wanted.id, quantity, place_id, expires_on });
      } else actions.push({ type: 'stock.add', product_id, place_id, quantity, expires_on });
    }
  }
  return actions;
}
