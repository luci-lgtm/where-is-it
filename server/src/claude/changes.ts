// Changes from Claude: checked and previewed first, and saved only as previewed.
import { z } from 'zod';
import { date, id, name, unit, type ActionRequest, type Person, type Unit } from '../../../shared/actions.ts';
import { formatQuantity } from '../../../shared/format.ts';
import {
  NotAsPreviewed, previewActions, runAsPreviewed, type Describe, type Preview, type Registry, type Step,
} from '../actions/run.ts';
import type { Row, RowChange } from '../actions/recorder.ts';
import { oneTimeStore } from '../auth/one-time.ts';
import type { Db } from '../db.ts';
import { AppError, type ErrorCode } from '../errors.ts';
import { localTime } from '../rules/expiry.ts';
import type { Saving } from '../saving.ts';
import { readPlaces } from './read.ts';

const LIFETIME_MS = 15 * 60 * 1000;
const LARGEST = 1_000_000;

const product_id = z
  .union([id, z.string().regex(/^\$\d+$/)])
  .describe('From find_items, or "$0", "$1"… for the item created by that change in this list, counting from 0');
const entry_id = id.describe('The stock entry, from find_items or list_expiring');
const place_id = id.describe('From list_places or find_items');
// Checked in `thousandths`, so that Claude gets an answer it can explain.
const quantity = z.number().describe('Above zero, with at most three decimals');
const ownUnit = unit.describe("The item's own unit. Others are refused, not converted");
const expires_on = date.optional().describe('Expiry date, YYYY-MM-DD');

const change = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('add_stock'), product_id, place_id, quantity, unit: ownUnit, expires_on }),
  z
    .strictObject({ type: z.literal('use_stock'), entry_id, quantity, unit: ownUnit })
    .describe('Some was used. To record that nothing is left, use all of it'),
  z
    .strictObject({ type: z.literal('set_count'), entry_id, quantity, unit: ownUnit })
    .describe('The person counted what is there'),
  z
    .strictObject({ type: z.literal('move_stock'), entry_id, place_id })
    .describe('Moves the whole entry. To move a part, use some and add it elsewhere, with the same date'),
  z
    .strictObject({ type: z.literal('set_expiry'), entry_id, expires_on: date.nullable().describe('YYYY-MM-DD, or null for none') }),
  z.strictObject({
    type: z.literal('create_product'),
    name,
    unit: unit.describe('What it is counted in'),
    is_food: z.boolean(),
    tags: z.array(name.max(30)).max(20).optional(),
    confirmed_new: z
      .boolean()
      .optional()
      .describe('Only after the person was shown the similar items and said that this is a new one'),
  }),
  z
    .strictObject({ type: z.literal('delete_product'), product_id: id.describe('From find_items') })
    .describe('Deletes the item, with all its stock'),
  z
    .strictObject({ type: z.literal('add_to_shopping_list'), product_id, quantity, unit: ownUnit })
    .describe('To buy. Replaces the quantity if the item is already on the list'),
  z
    .strictObject({
      type: z.literal('tick_off'), shopping_id: id.describe('From get_shopping_list'), quantity, unit: ownUnit, place_id, expires_on,
    })
    .describe('It was bought. Also adds the stock, so never send add_stock for the same purchase'),
]);

export const changeList = z.array(change).min(1).max(20);

type Change = z.infer<typeof change>;
type Action = ActionRequest['actions'][number];

const fail = (code: ErrorCode, at: number, message: string, details: object = {}) =>
  new AppError(code, message, { change: at, ...details });

/** What Claude asked for, as the app's own actions, one for each. Every id must already exist. */
function toActions(db: Db, changes: Change[]): Action[] {
  const unitWhere = (sql: string, value: number) => (db.prepare(sql).get(value) as { unit: Unit } | undefined)?.unit;

  return changes.map((asked, at): Action => {
    function found<T>(value: T | undefined, field: string, what: string): T {
      if (value === undefined) throw fail('not_found', at, `There is no ${what} with this id. Look it up again`, { field });
      return value;
    }
    const entryUnit = (entry: number) =>
      found(unitWhere('SELECT unit FROM stock_entry JOIN product ON product.id = product_id WHERE stock_entry.id = ?', entry), 'entry_id', 'stock entry');
    const placeOf = (place: number) => {
      found(db.prepare('SELECT 1 FROM place WHERE id = ?').get(place), 'place_id', 'place');
      return place;
    };
    const productUnit = (product: number | string) => {
      if (typeof product === 'number') return found(unitWhere('SELECT unit FROM product WHERE id = ?', product), 'product_id', 'item');
      const number = Number(product.slice(1));
      const created = number < at ? changes[number] : undefined;
      if (created?.type !== 'create_product') {
        throw fail('invalid_input', at, `${product} does not refer to an item created earlier in this list`, { field: 'product_id' });
      }
      return created.unit;
    };
    function thousandths(input: { quantity: number; unit: Unit }, right: Unit) {
      if (input.unit !== right) {
        throw fail('invalid_input', at, `This item is counted in ${right}, not ${input.unit}`, { field: 'unit', unit: right });
      }
      const { quantity } = input;
      if (!(quantity > 0 && quantity <= LARGEST) || Number(quantity.toFixed(3)) !== quantity) {
        throw fail('invalid_input', at, 'The quantity must be above zero, up to a million, with at most three decimals', { field: 'quantity' });
      }
      return Math.round(quantity * 1000);
    }

    switch (asked.type) {
      case 'add_stock':
        return {
          type: 'stock.add', product_id: asked.product_id, quantity: thousandths(asked, productUnit(asked.product_id)),
          place_id: placeOf(asked.place_id), expires_on: asked.expires_on ?? null,
        };
      case 'use_stock':
        return { type: 'stock.adjust', entry_id: asked.entry_id, difference: -thousandths(asked, entryUnit(asked.entry_id)) };
      case 'set_count':
        return { type: 'stock.set', entry_id: asked.entry_id, quantity: thousandths(asked, entryUnit(asked.entry_id)) };
      case 'move_stock':
        entryUnit(asked.entry_id);
        return { type: 'stock.move', entry_ids: [asked.entry_id], place_id: placeOf(asked.place_id) };
      case 'set_expiry':
        entryUnit(asked.entry_id);
        return { type: 'stock.set_expiry', entry_id: asked.entry_id, expires_on: asked.expires_on };
      case 'create_product':
        return {
          type: 'product.create', name: asked.name, unit: asked.unit, is_food: asked.is_food, tags: asked.tags ?? [],
          allow_similar: asked.confirmed_new ?? false,
        };
      case 'delete_product':
        productUnit(asked.product_id);
        return { type: 'product.delete', id: asked.product_id };
      case 'add_to_shopping_list':
        return { type: 'shopping.add', product_id: asked.product_id, quantity: thousandths(asked, productUnit(asked.product_id)) };
      case 'tick_off': {
        const right = found(
          unitWhere(
            `SELECT unit FROM shopping_entry JOIN product ON product.id = product_id
             WHERE shopping_entry.id = ? AND ticked_at IS NULL`,
            asked.shopping_id,
          ),
          'shopping_id',
          'open shopping list entry',
        );
        return {
          type: 'shopping.tick', id: asked.shopping_id, quantity: thousandths(asked, right), place_id: placeOf(asked.place_id),
          expires_on: asked.expires_on ?? null,
        };
      }
    }
  });
}

const sameRow = ({ before, after }: RowChange) => JSON.stringify(before) === JSON.stringify(after);

/** Turns what each step did to the rows into text. `notes` collects what the person should look at. */
function createDescribe(db: Db, today: string, notes: string[]): Describe {
  let places: ReturnType<typeof readPlaces> | undefined;

  return ({ action, rows }: Step) => {
    places ??= readPlaces(db); // here, so that it is read inside the transaction
    const path = (row: Row) => places!.path(Number(row.place_id));
    const productOf = (row: Row) =>
      (db.prepare('SELECT name, unit, is_food FROM product WHERE id = ?').get(row.product_id) ??
        rows.find((r) => r.table === 'product' && r.id === row.product_id)!.before) as { name: string; unit: Unit; is_food: 0 | 1 };
    const amount = (row: Row | null, { unit }: { unit: Unit }) => formatQuantity(Number(row?.quantity ?? 0), unit);
    const expiry = (row: Row) => (row.expires_on ? `expires ${row.expires_on}` : 'no expiry date');

    function stockLine({ before, after }: RowChange) {
      const row = (after ?? before)!;
      const product = productOf(row);
      if (before && after && before.place_id !== after.place_id) {
        const dated = after.expires_on ? `, ${expiry(after)}` : '';
        return `${product.name}, ${amount(after, product)}${dated}: ${path(before)} → ${path(after)}`;
      }
      if (before && after && before.expires_on !== after.expires_on) {
        return `${product.name}, ${path(after)}, ${amount(after, product)}: ${expiry(before)} → ${expiry(after)}`;
      }
      // A date is worth mentioning when food has none.
      const dated = row.expires_on || product.is_food ? `, ${expiry(row)}` : '';
      return `${product.name}, ${path(row)}${dated}: ${amount(before, product)} → ${amount(after, product)}`;
    }

    function shoppingLine({ before, after }: RowChange) {
      const product = productOf((after ?? before)!);
      if (!before) return `${product.name} is added to the shopping list, ${amount(after, product)}`;
      if (!after) {
        return before.ticked_at ? null : `${product.name} is removed from the shopping list, ${amount(before, product)}`;
      }
      if (!before.ticked_at && after.ticked_at) return `${product.name} is ticked off the shopping list`;
      const fixed = before.origin === 'automatic' && after.origin === 'manual' ? ', and no longer follows the minimum' : '';
      return `${product.name} on the shopping list: ${amount(before, product)} → ${amount(after, product)}${fixed}`;
    }

    function productLine({ id, before, after }: RowChange) {
      if (!after) return `${before!.name} is deleted`;
      if (before) return null; // only remembers the last place, for the next restock
      const tags = db
        .prepare('SELECT name FROM product_tag JOIN tag ON tag.id = tag_id WHERE product_id = ? ORDER BY name_key')
        .all(id) as { name: string }[];
      const details = [
        `counted in ${after.unit}`,
        ...(after.is_food ? ['food'] : []),
        ...(tags.length ? [`tags: ${tags.map((tag) => tag.name).join(', ')}`] : []),
      ];
      return `New item: ${after.name} (${details.join('; ')})`;
    }

    function line(row: RowChange) {
      if (row.table === 'stock_entry') return stockLine(row);
      if (row.table === 'shopping_entry') return shoppingLine(row);
      if (row.table === 'product') return productLine(row);
      if (row.table === 'tag') return row.before ? `Unused tag “${row.before.name}” is deleted` : `New tag: ${row.after!.name}`;
      return null; // tags put on an item are named with it
    }

    const lines = rows.flatMap((row) => {
      const text = line(row);
      return text === null ? [] : [row.derived ? `Automatic: ${text}` : text];
    });

    const bought = rows.filter((r) => r.table === 'shopping_entry' && !r.after && r.before!.ticked_at);
    if (bought.length) lines.push(`${productOf(bought[0]!.before!).name}: ticked off entries deleted from the shopping list: ${bought.length}`);

    const [first] = rows;
    if (action.type === 'stock.adjust' && first?.before) {
      const used = -Number(action.difference);
      if (used > Number(first.before.quantity)) {
        const product = productOf(first.before);
        notes.push(
          `Only ${amount(first.before, product)} of ${product.name} is recorded there, less than the ${formatQuantity(used, product.unit)} used`,
        );
      }
    }
    if (typeof action.expires_on === 'string' && action.expires_on < today) {
      notes.push(`The expiry date ${action.expires_on} has already passed`);
    }
    if (first && rows.every(sameRow)) notes.push(`Already so, nothing changes: ${lines.join('; ')}`);
    return lines;
  };
}

/** An error from the app's rules, with what Claude needs to go on. */
function explained(db: Db, error: AppError, at: number): AppError {
  if (error.code !== 'similar_products' && error.code !== 'name_taken') return fail(error.code, at, error.message);
  const exists = db.prepare('SELECT 1 FROM product WHERE id = ?');
  // One created earlier in the same list has no lasting id.
  const products = (error.details as { id: number; name: string }[]).map(({ id, name }) =>
    exists.get(id) ? { product_id: id, name } : { name, created_earlier_in_this_list: true },
  );
  return fail(error.code, at, error.message, { products });
}

interface Prepared {
  personId: number;
  actions: Action[];
  preview: Preview;
  /** Once saved: the answer, given again if the save is repeated. */
  saved?: { saved: true; preview: string[]; history_ids: number[] };
}

/** Prepares and saves. Prepared changes are kept in memory, and lost on a restart. */
export function createChanges({ db, registry, saving, now }: { db: Db; registry: Registry; saving: Saving; now: () => Date }) {
  const prepared = oneTimeStore<Prepared>(LIFETIME_MS, now);
  const request = (actions: Action[]) => ({ source: 'claude' as const, actions });

  return {
    prepare(person: Person, changes: Change[]) {
      const time = now();
      const actions = toActions(db, changes);
      const notes: string[] = [];
      const describe = createDescribe(db, localTime(time).date, notes);
      let done = 0;
      let preview: Preview;
      try {
        preview = previewActions(db, registry, person, request(actions), (step) => (done++, describe(step)), time);
      } catch (error) {
        throw error instanceof AppError ? explained(db, error, done) : error;
      }
      return {
        prepared_id: prepared.add({ personId: person.id, actions, preview }),
        valid_until: new Date(time.getTime() + LIFETIME_MS).toISOString(),
        preview: preview.lines,
        notes,
      };
    },

    save(person: Person, preparedId: string) {
      const found = prepared.peek(preparedId);
      if (!found || found.personId !== person.id) {
        throw new AppError(
          'not_prepared',
          'There is no such prepared change, or it is older than 15 minutes. Look up what is there now, then prepare it again and ask again',
        );
      }
      if (found.saved) return found.saved;
      const time = now();
      const describe = createDescribe(db, localTime(time).date, []);
      try {
        return saving(() => {
          const changes = runAsPreviewed(db, registry, person, request(found.actions), found.preview, describe, time);
          // Before anyone is told, so that a repeated save never saves twice.
          found.saved = { saved: true, preview: found.preview.lines, history_ids: changes.map((c) => c.id) };
          return found.saved;
        });
      } catch (error) {
        const outdated = error instanceof NotAsPreviewed;
        if (!outdated && !(error instanceof AppError)) throw error;
        prepared.take(preparedId);
        throw new AppError(
          'changed_since',
          outdated
            ? 'Nothing was saved: something changed since the preview. Prepare it again, show the new preview and ask again'
            : `Nothing was saved: this can no longer be done. ${error.message}. Look up what is there now`,
          { preview: outdated ? error.lines : [] },
        );
      }
    },
  };
}

export type Changes = ReturnType<typeof createChanges>;
