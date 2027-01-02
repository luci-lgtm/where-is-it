import { z } from 'zod';
import type { ActionRequest, ChangeSummary, Person, Source } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { applyMinimums } from './minimum.ts';
import { Recorder } from './recorder.ts';

export interface ActionContext {
  db: Db;
  person: Person;
  now: Date;
  /** All writes go through here, so that they reach the history and can be undone. */
  record: Recorder;
}

export interface ActionDefinition<S extends z.ZodType = z.ZodType> {
  schema: S;
  /** Returns the id of what was created or changed, and a readable summary. */
  apply(context: ActionContext, input: z.infer<S>): { id: number; summary: string };
}

/** Each story adds its actions to a registry. */
export type Registry = Record<string, ActionDefinition<any>>;

export const defineAction = <S extends z.ZodType>(definition: ActionDefinition<S>) => definition;

export function saveChange(
  context: ActionContext,
  change: { source: Source; action: string; summary: string; undoesId?: number },
): ChangeSummary {
  const result = context.db
    .prepare(
      `INSERT INTO change (person_id, person_name, at, source, action, summary, rows, undoes_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      context.person.id,
      context.person.name ?? context.person.email,
      context.now.toISOString(),
      change.source,
      change.action,
      change.summary,
      JSON.stringify(context.record.rows),
      change.undoesId ?? null,
    );
  return { id: Number(result.lastInsertRowid), summary: change.summary };
}

/** Replaces "$0", "$1"… with the id produced by that earlier action. */
function resolveReferences(value: unknown, ids: number[]): unknown {
  if (Array.isArray(value)) return value.map((item) => resolveReferences(item, ids));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveReferences(v, ids)]));
  }
  const reference = typeof value === 'string' ? /^\$(\d+)$/.exec(value) : null;
  if (!reference) return value;
  const id = ids[Number(reference[1])];
  if (id === undefined) throw new AppError('invalid_input', `${value} does not refer to an earlier action`);
  return id;
}

/** Runs the actions in one transaction: all of them, each with its history entry, or none. */
export function runActions(
  db: Db,
  registry: Registry,
  person: Person,
  request: { source: Source; actions: ActionRequest['actions'] },
  now = new Date(),
): ChangeSummary[] {
  return db.transaction(() => {
    const ids: number[] = [];
    return request.actions.map(({ type, ...fields }) => {
      const definition = Object.hasOwn(registry, type) ? registry[type] : undefined;
      if (!definition) throw new AppError('invalid_input', `Unknown action: ${type}`);
      const resolved = Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [
          key,
          key === 'id' || key.endsWith('_id') || key.endsWith('_ids') ? resolveReferences(value, ids) : value,
        ]),
      );
      const context: ActionContext = { db, person, now, record: new Recorder(db) };
      const { id, summary } = definition.apply(context, definition.schema.parse(resolved));
      ids.push(id);
      applyMinimums(context, type === 'shopping.tick');
      return saveChange(context, { source: request.source, action: type, summary });
    });
  })();
}
