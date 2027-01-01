import { z } from 'zod';
import { unit, type Place, type Snapshot, type Unit } from '../../../shared/actions.ts';
import { canCreate, entriesOf, needsEntry, needsQuantity, type Proposal, type ProposalKind } from '../../../shared/assistant.ts';
import { UNIT_LABELS } from '../../../shared/format.ts';
import { createSearch, normalise, similarNames } from '../../../shared/search.ts';
import { localTime } from '../rules/expiry.ts';
import { expiryDate, spokenDate } from './dates.ts';
import type { Model } from './model.ts';

/**
 * What the model fills in. Names stay as spoken; the server finds what they mean.
 * Fields that were not mentioned are left out, which also makes the answer faster.
 */
export const understood = z.object({
  changes: z
    .array(
      z.object({
        what: z.enum(['put', 'used', 'used_up', 'left', 'moved', 'expires', 'to_buy', 'bought', 'off_list', 'delete']),
        product: z.string(),
        quantity: z.number().optional(),
        unit: unit.optional(),
        place: z.string().optional(),
        place_inside: z.string().optional(),
        from_place: z.string().optional(),
        expires: spokenDate.optional(),
        is_food: z.boolean().optional(),
      }),
    )
    .max(10),
});
export type Understood = z.infer<typeof understood>['changes'][number];

/** Taking something off the shopping list is done by hand. It is named so that it is never read as deleting the item. */
const KINDS: Record<Understood['what'], ProposalKind | null> = {
  put: 'add',
  used: 'use',
  used_up: 'use',
  left: 'set',
  moved: 'move',
  expires: 'set_expiry',
  to_buy: 'buy',
  bought: 'bought',
  off_list: null,
  delete: 'delete',
};

const instructions = (places: string[]) => `You read short notes about a household's things, in Romanian or English, and list the changes they describe as JSON.

"what" is one of:
- put: something was put or stored in a place
- used: some of it was used, eaten or taken out
- used_up: none is left, or it was thrown away
- left: somebody counted how much there is now
- moved: something went from one place in the house to another
- expires: the note only tells when something expires
- to_buy: it is missing and must be bought in the future
- bought: it was already bought, in the past. Bought and then put somewhere is one change, bought with a place
- off_list: the note asks to take it off the shopping list
- delete: the note asks to delete the item itself, and does not mention a list

Rules:
- One change for each product. If the note is a question or describes none of these, the list is empty.
- product: copied from the note in its own language, never translated. Use the basic form, without article or quantity: "laptele" is "lapte", "the eggs" is "eggs".
- quantity and unit: only if the note says them. Half is 0.5. Bags, boxes, jars and "pachete" are pack.
- place: where it is now. from_place: where it was taken from. If the place is one of these, even in another language, write it exactly like this: ${places.join(', ') || 'none yet'}. Otherwise copy it from the note. place_inside: the bigger place around it, if the note says it.
- expires: only if the note says it. A date gives day, month and year, only those that were said. A day counted from today gives in_days.
- is_food: true for food and drink.
- Leave out every field the note says nothing about.`;

/** Worked examples, which a small model follows better than rules. */
const EXAMPLES: [string, Understood[]][] = [
  ['Am pus trei kile de cartofi în beci, expiră pe douăzeci', [{ what: 'put', product: 'cartofi', quantity: 3, unit: 'kg', place: 'beci', expires: { day: 20 }, is_food: true }]],
  ['I bought two boxes of tea and put them on the shelf in the office', [{ what: 'bought', product: 'tea', quantity: 2, unit: 'pack', place: 'shelf', place_inside: 'office', is_food: true }]],
  ['Am cumpărat becuri', [{ what: 'bought', product: 'becuri', is_food: false }]],
  ['Nu mai avem zahăr, și trebuie luat și săpun', [{ what: 'used_up', product: 'zahăr', is_food: true }, { what: 'to_buy', product: 'săpun', is_food: false }]],
  ['I took the ladder from the garage to the garden', [{ what: 'moved', product: 'ladder', from_place: 'garage', place: 'garden', is_food: false }]],
  ['Smântâna expiră peste două zile', [{ what: 'expires', product: 'smântână', expires: { in_days: 2 }, is_food: true }]],
  ['The ham in the cellar is good until May 4', [{ what: 'expires', product: 'ham', from_place: 'cellar', expires: { day: 4, month: 5 }, is_food: true }]],
  ['Am mâncat un sfert de kil de șuncă', [{ what: 'used', product: 'șuncă', quantity: 0.25, unit: 'kg', is_food: true }]],
  ['Am pus 5 baterii și o conservă de ton în sertar, conserva e bună până în august 2029', [{ what: 'put', product: 'baterii', quantity: 5, place: 'sertar', is_food: false }, { what: 'put', product: 'conservă de ton', quantity: 1, place: 'sertar', expires: { month: 8, year: 2029 }, is_food: true }]],
  ['Mai sunt 7 mere în ladă', [{ what: 'left', product: 'mere', quantity: 7, from_place: 'ladă', is_food: true }]],
  ['I ate one pear, there are 3 left', [{ what: 'used', product: 'pear', quantity: 1, is_food: true }, { what: 'left', product: 'pear', quantity: 3, is_food: true }]],
  ['Șterge ciocanul', [{ what: 'delete', product: 'ciocan', is_food: false }]],
  ['Scoate pâinea de pe lista de cumpărături', [{ what: 'off_list', product: 'pâine', is_food: true }]],
  ['Am luat 3 cartofi din beci', [{ what: 'used', product: 'cartofi', quantity: 3, from_place: 'beci', is_food: true }]],
  ['Unde e scara?', []],
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const SCALE: Partial<Record<Unit, { base: string; size: number }>> = {
  kg: { base: 'g', size: 1000 },
  g: { base: 'g', size: 1 },
  l: { base: 'ml', size: 1000 },
  ml: { base: 'ml', size: 1 },
};

/** The same amount in another unit, or null when they measure different things. */
export function convert(amount: number, from: Unit, to: Unit): number | null {
  if (from === to) return amount;
  const [a, b] = [SCALE[from], SCALE[to]];
  // A box and a piece are both counted.
  if (!a && !b) return amount;
  return a && b && a.base === b.base ? (amount * a.size) / b.size : null;
}

/** The one thing with this name, or everything it may mean, best first. */
function match<T extends { id: number; name: string }>(spoken: string, all: T[]): { exact: T[]; possible: T[] } {
  const key = normalise(spoken);
  if (!key) return { exact: [], possible: [] };
  const exact = all.filter((item) => normalise(item.name) === key);
  if (exact.length) return { exact, possible: exact };
  const similar = similarNames(spoken, all);
  const search = createSearch(all.map(({ id, name }) => ({ id, name, tags: '' })));
  const found = search(spoken).flatMap((id) => all.filter((item) => item.id === id));
  return { exact: [], possible: [...new Set([...similar, ...found])].slice(0, 6) };
}

export function findPlaces(places: Place[], spoken?: string, inside?: string): Place[] {
  if (!spoken) return [];
  const { possible } = match(spoken, places);
  if (!inside || possible.length < 2) return possible;
  const around = new Set(match(inside, places).possible.map((p) => p.id));
  const narrowed = possible.filter((place) => {
    for (let id = place.parent_id; id !== null; id = places.find((p) => p.id === id)?.parent_id ?? null) {
      if (around.has(id)) return true;
    }
    return false;
  });
  return narrowed.length ? narrowed : possible;
}

/** Turns one understood change into something to check and confirm. */
export function propose(change: Understood, data: Snapshot, today: string): Proposal | null {
  const words = change.product.trim().replace(/\s+/g, ' ').slice(0, 100);
  const name = words.charAt(0).toUpperCase() + words.slice(1);
  let kind = KINDS[change.what];
  if (!name || !kind) return null;
  const notes: string[] = [];

  const { exact, possible } = match(name, data.products);
  // Something in stock can only be an existing product, so a single candidate is enough.
  // Deleting takes the exact name; anything else is for the person to choose.
  const product = exact[0] ?? (!canCreate(kind) && kind !== 'delete' && possible.length === 1 ? possible[0] : undefined);
  if (kind === 'delete' && !possible.length) notes.push(`There is no item called ${name}.`);

  const where = !canCreate(kind) && kind !== 'move' ? (change.from_place ?? change.place) : change.place;
  const places = findPlaces(data.places, where, change.place_inside);
  if (where && !places.length) notes.push(`There is no place called ${where}.`);

  let entry;
  if (!canCreate(kind) && product) {
    const entries = entriesOf(data.stock, product.id);
    const source = kind === 'move' ? findPlaces(data.places, change.from_place) : places;
    const isInside = (placeId: number | null): boolean =>
      placeId !== null &&
      (source.some((p) => p.id === placeId) || isInside(data.places.find((p) => p.id === placeId)?.parent_id ?? null));
    const there = entries.find((e) => isInside(e.place_id));
    if (kind === 'delete') {
      // Deleted from one place while it is also kept in another: only that stock goes.
      if (there && entries.some((e) => !isInside(e.place_id))) {
        kind = 'use';
        entry = there;
        notes.push(`${product.name} is also kept elsewhere, so only this stock is removed.`);
      } else if (source.length && !there) notes.push(`${product.name} is not in ${source[0]!.name}.`);
    } else if (kind === 'set' && !there && (source.length || !entries.length)) {
      kind = 'add'; // counted where the app knew of none
    } else entry = there ?? entries[0];
    if (!needsEntry(kind) || change.what === 'delete') {
      // Nothing more to say about the stock.
    } else if (!entry) notes.push(`${product.name} is not in stock.`);
    else if (entries.length > 1) notes.push('It is in stock more than once. Check which one.');
  }

  if (kind === 'set' && !possible.length) kind = 'add';

  const unitUsed = product?.unit ?? change.unit ?? 'piece';
  const said = needsQuantity(kind) && change.quantity && change.quantity > 0 ? change.quantity : null;
  let amount = said === null ? 1 : convert(said, change.unit ?? unitUsed, unitUsed);
  if (amount === null) {
    notes.push(`${product!.name} is counted in ${UNIT_LABELS[unitUsed]}. Check the quantity.`);
    amount = 1;
  }
  let quantity = Math.min(Math.max(Math.round(amount * 1000), 1), 1_000_000_000);
  if ((change.what === 'used_up' || change.what === 'delete') && entry) quantity = entry.quantity;
  // A count without a number says nothing.
  if (change.what === 'left' && said === null) quantity = 0;

  let placeId = places.length === 1 ? places[0]!.id : null;
  // Nothing said about the place: where it was kept last.
  if (!where && canCreate(kind)) placeId = product?.last_place_id ?? null;

  const mentioned = change.expires && Object.values(change.expires).some((part) => part !== undefined);
  const expires = mentioned ? expiryDate(change.expires!, today) : null;
  if (mentioned && !expires) notes.push('Check the expiry date.');

  return {
    kind,
    product_id: product?.id ?? null,
    name,
    product_choices: product ? [] : possible.map((p) => p.id),
    is_new: false,
    unit: unitUsed,
    is_food: product ? Boolean(product.is_food) : (change.is_food ?? Boolean(expires)),
    quantity,
    place_id: needsEntry(kind) && kind !== 'move' ? null : placeId,
    place_choices: places.length > 1 ? places.map((p) => p.id) : [],
    entry_id: entry?.id ?? null,
    expires_on: expires ?? (kind === 'set_expiry' ? (entry?.expires_on ?? null) : null),
    note: notes.join(' ') || null,
  };
}

/** Reads an instruction. Writes nothing. */
export async function interpret(model: Model, modelName: string, text: string, data: Snapshot, now: Date): Promise<Proposal[]> {
  const today = localTime(now).date;
  const weekday = WEEKDAYS[new Date(`${today}T12:00:00Z`).getUTCDay()]!;
  const { changes } = await model.ask({
    model: modelName,
    instructions: instructions([...new Set(data.places.map((p) => p.name))].slice(0, 100)),
    examples: EXAMPLES.map(([note, answer]) => [note, { changes: answer }]),
    // Last, so that everything before it stays the same and is read only once.
    text: `${text}\n(today is ${weekday}, ${today})`,
    answer: understood,
  });
  return changes.flatMap((change) => propose(change, data, today) ?? []);
}

const suggested = z.object({ tags: z.array(z.string()).max(8) });

/** Tags that could fit an item. Saved only if the person taps them. */
export async function suggestTags(model: Model, modelName: string, name: string, data: Snapshot): Promise<string[]> {
  const known = data.tags.map((tag) => tag.name);
  const { tags } = await model.ask({
    model: modelName,
    instructions: `You suggest 2 to 4 short tags that group a household item with similar ones, such as its category or use. One or two words each, lowercase, in the language of the item's name. Do not repeat the name. Prefer these existing tags when they fit: ${known.slice(0, 60).join(', ') || 'none yet'}.`,
    text: name,
    answer: suggested,
  });
  const seen = new Set([normalise(name)]);
  return tags
    .map((tag) => tag.trim().replaceAll(',', ' '))
    .filter((tag) => tag && tag.length <= 30 && !seen.has(normalise(tag)) && seen.add(normalise(tag)))
    .map((tag) => known.find((k) => normalise(k) === normalise(tag)) ?? tag)
    .slice(0, 4);
}
