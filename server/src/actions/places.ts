import { z } from 'zod';
import { id, name, placeKind, type Place } from '../../../shared/actions.ts';
import { normalise } from '../../../shared/search.ts';
import { AppError } from '../errors.ts';
import { mustGet } from './common.ts';
import { defineAction, type ActionContext } from './run.ts';

const isTop = (kind: Place['kind']) => kind === 'level' || kind === 'cabin';

/** The parent must fit the kind, and a place can never end up inside itself. */
function checkParent({ record }: ActionContext, kind: Place['kind'], parentId: number | null, self?: number) {
  if (isTop(kind)) {
    if (parentId !== null) throw new AppError('invalid_input', 'A floor or the cabin cannot be inside another place');
    return;
  }
  if (parentId === null) throw new AppError('invalid_input', 'Choose where this place is');
  for (let next: number | null = parentId; next !== null; ) {
    if (next === self) throw new AppError('invalid_input', 'A place cannot be moved inside itself');
    next = mustGet<Place>(record, 'place', next).parent_id;
  }
}

function checkName({ db }: ActionContext, value: string, parentId: number | null, self = 0) {
  const taken = db
    .prepare('SELECT 1 FROM place WHERE ifnull(parent_id, 0) = ? AND name_key = ? AND id <> ?')
    .get(parentId ?? 0, normalise(value), self);
  if (taken) throw new AppError('name_taken', `There is already a place called ${value} there`);
}

function levelOf(context: ActionContext, placeId: number): number {
  const { parent_id } = mustGet<Place>(context.record, 'place', placeId);
  return parent_id === null ? placeId : levelOf(context, parent_id);
}

/** Shapes are in the coordinates of one level, so they mean nothing on another. */
function forgetShapes(context: ActionContext, placeId: number) {
  const { db, record } = context;
  if (record.get('place', placeId)!.shape !== null) record.update('place', placeId, { shape: null });
  for (const child of db.prepare('SELECT id FROM place WHERE parent_id = ?').all(placeId)) {
    forgetShapes(context, (child as { id: number }).id);
  }
}

export const placeActions = {
  'place.create': defineAction({
    schema: z.strictObject({ parent_id: id.nullable().default(null), kind: placeKind, name }),
    apply(context, input) {
      checkParent(context, input.kind, input.parent_id);
      checkName(context, input.name, input.parent_id);
      const created = context.record.insert('place', { ...input, name_key: normalise(input.name) });
      return { id: created, summary: `Added the place ${input.name}` };
    },
  }),

  'place.update': defineAction({
    schema: z.strictObject({
      id,
      name: name.optional(),
      parent_id: id.nullable().optional(),
      sort_order: z.number().int().optional(),
    }),
    apply(context, { id: placeId, ...changes }) {
      const place = mustGet<Place>(context.record, 'place', placeId);
      const next = { ...place, ...changes };
      checkParent(context, place.kind, next.parent_id, placeId);
      checkName(context, next.name, next.parent_id, placeId);
      const level = levelOf(context, placeId);
      context.record.update('place', placeId, {
        name: next.name,
        name_key: normalise(next.name),
        parent_id: next.parent_id,
        sort_order: next.sort_order,
      });
      if (levelOf(context, placeId) !== level) forgetShapes(context, placeId);
      const summary =
        next.name !== place.name ? `Renamed ${place.name} to ${next.name}` : `Moved the place ${place.name}`;
      return { id: placeId, summary };
    },
  }),

  'place.delete': defineAction({
    schema: z.strictObject({ id }),
    apply({ db, record }, input) {
      const place = mustGet<Place>(record, 'place', input.id);
      const used =
        db.prepare('SELECT 1 FROM place WHERE parent_id = ?').get(input.id) ??
        db.prepare('SELECT 1 FROM stock_entry WHERE place_id = ?').get(input.id);
      if (used) throw new AppError('place_not_empty', `${place.name} is not empty yet`);
      // Recorded here, so that undo restores the restock hints too.
      for (const product of db.prepare('SELECT id FROM product WHERE last_place_id = ?').all(input.id)) {
        record.update('product', (product as { id: number }).id, { last_place_id: null });
      }
      record.delete('place', input.id);
      return { id: input.id, summary: `Deleted the place ${place.name}` };
    },
  }),
};
