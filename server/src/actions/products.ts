import { z } from 'zod';
import { id, name, quantity, unit, type Product } from '../../../shared/actions.ts';
import { normalise, similarNames } from '../../../shared/search.ts';
import { AppError } from '../errors.ts';
import { mustGet } from './common.ts';
import { defineAction, type ActionContext } from './run.ts';

const minimum = quantity.min(1);
const tags = z.array(name.max(30)).max(20);

/** An identical name is refused; a similar one is refused until the person insists. */
function checkName({ db }: ActionContext, value: string, allowSimilar: boolean, self = 0) {
  const others = db.prepare('SELECT id, name FROM product WHERE id <> ?').all(self) as Pick<Product, 'id' | 'name'>[];
  const same = others.filter((p) => normalise(p.name) === normalise(value));
  if (same.length) throw new AppError('name_taken', `${same[0]!.name} already exists`, same);
  const similar = allowSimilar ? [] : similarNames(value, others);
  if (similar.length) {
    throw new AppError('similar_products', `Did you mean ${similar.map((p) => p.name).join(' or ')}?`, similar);
  }
}

/** Removes a link, and the tag itself once nothing uses it. */
function unlink({ db, record }: ActionContext, link: { id: number; tag_id: number }) {
  record.delete('product_tag', link.id);
  if (!db.prepare('SELECT 1 FROM product_tag WHERE tag_id = ?').get(link.tag_id)) record.delete('tag', link.tag_id);
}

const links = ({ db }: ActionContext, productId: number) =>
  db.prepare('SELECT id, tag_id FROM product_tag WHERE product_id = ?').all(productId) as {
    id: number;
    tag_id: number;
  }[];

function setTags(context: ActionContext, productId: number, names: string[]) {
  const { db, record } = context;
  const wanted = new Set(
    names.map((tagName) => {
      const key = normalise(tagName);
      const found = db.prepare('SELECT id FROM tag WHERE name_key = ?').get(key) as { id: number } | undefined;
      return found?.id ?? record.insert('tag', { name: tagName, name_key: key });
    }),
  );
  for (const link of links(context, productId)) {
    if (!wanted.delete(link.tag_id)) unlink(context, link);
  }
  for (const tagId of wanted) record.insert('product_tag', { product_id: productId, tag_id: tagId });
}

export const productActions = {
  'product.create': defineAction({
    schema: z.strictObject({
      name,
      unit: unit.default('piece'),
      is_food: z.boolean().default(false),
      minimum: minimum.nullable().default(null),
      tags: tags.default([]),
      allow_similar: z.boolean().default(false),
    }),
    apply(context, input) {
      checkName(context, input.name, input.allow_similar);
      const created = context.record.insert('product', {
        name: input.name,
        name_key: normalise(input.name),
        unit: input.unit,
        is_food: input.is_food ? 1 : 0,
        minimum: input.minimum,
      });
      setTags(context, created, input.tags);
      return { id: created, summary: `Added ${input.name}` };
    },
  }),

  'product.update': defineAction({
    schema: z.strictObject({
      id,
      name: name.optional(),
      unit: unit.optional(),
      is_food: z.boolean().optional(),
      minimum: minimum.nullable().optional(),
      tags: tags.optional(),
      allow_similar: z.boolean().default(false),
    }),
    apply(context, input) {
      const product = mustGet<Product>(context.record, 'product', input.id);
      const newName = input.name ?? product.name;
      if (normalise(newName) !== normalise(product.name)) {
        checkName(context, newName, input.allow_similar, input.id);
      }
      if (input.unit && input.unit !== product.unit) {
        if (context.db.prepare('SELECT 1 FROM stock_entry WHERE product_id = ?').get(input.id)) {
          throw new AppError('invalid_input', 'The unit cannot change while there is stock');
        }
      }
      context.record.update('product', input.id, {
        name: newName,
        name_key: normalise(newName),
        unit: input.unit ?? product.unit,
        is_food: input.is_food === undefined ? product.is_food : input.is_food ? 1 : 0,
        minimum: input.minimum === undefined ? product.minimum : input.minimum,
      });
      if (input.tags) setTags(context, input.id, input.tags);
      const summary = newName !== product.name ? `Renamed ${product.name} to ${newName}` : `Edited ${newName}`;
      return { id: input.id, summary };
    },
  }),

  'product.delete': defineAction({
    schema: z.strictObject({ id }),
    apply(context, input) {
      const { db, record } = context;
      const product = mustGet<Product>(record, 'product', input.id);
      for (const entry of db.prepare('SELECT id FROM stock_entry WHERE product_id = ?').all(input.id)) {
        record.delete('stock_entry', (entry as { id: number }).id);
      }
      for (const entry of db.prepare('SELECT id FROM shopping_entry WHERE product_id = ?').all(input.id)) {
        record.delete('shopping_entry', (entry as { id: number }).id);
      }
      for (const link of links(context, input.id)) unlink(context, link);
      record.delete('product', input.id);
      return { id: input.id, summary: `Deleted ${product.name}` };
    },
  }),
};
