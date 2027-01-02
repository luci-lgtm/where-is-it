import { z } from 'zod';
import type { ActionRequest, ChangeSummary, Person, Source } from '../../../shared/actions.ts';
import type { Db } from '../db.ts';
import { AppError } from '../errors.ts';
import { applyMinimums } from './minimum.ts';
import { HOUSEKEEPING, Recorder, type RowChange } from './recorder.ts';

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

type Request = { source: Source; actions: ActionRequest['actions'] };

/** One action that has just run, and every row it touched. */
export interface Step {
  action: ActionRequest['actions'][number];
  rows: readonly RowChange[];
}

/** Runs the actions in order. Must be inside a transaction. */
function perform(
  db: Db,
  registry: Registry,
  person: Person,
  request: Request,
  now: Date,
  onStep?: (step: Step) => void,
): ChangeSummary[] {
  const ids: number[] = [];
  return request.actions.map((action) => {
    const { type, ...fields } = action;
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
    onStep?.({ action, rows: context.record.rows });
    return saveChange(context, { source: request.source, action: type, summary });
  });
}

/** Runs the actions in one transaction: all of them, each with its history entry, or none. */
export function runActions(db: Db, registry: Registry, person: Person, request: Request, now = new Date()): ChangeSummary[] {
  return db.transaction(() => perform(db, registry, person, request, now))();
}

/** What a run does: as text for a person, and the state it starts from. */
export interface Preview {
  lines: string[];
  before: string;
}

/** The text for one step. Called inside the transaction, right after the step. */
export type Describe = (step: Step) => string[];

/** Each affected row as it was. Rows the run itself creates are left out: their ids depend on unrelated changes. */
function stateBefore(rows: RowChange[]): string {
  const first = new Map<string, RowChange['before']>();
  for (const { table, id, before } of rows) {
    const key = `${table} ${id}`;
    if (!first.has(key)) first.set(key, before && { ...before, [HOUSEKEEPING]: null });
  }
  return JSON.stringify([...first].filter(([, before]) => before).sort(([a], [b]) => (a < b ? -1 : 1)));
}

function performAndDescribe(db: Db, registry: Registry, person: Person, request: Request, describe: Describe, now: Date) {
  const rows: RowChange[] = [];
  const lines: string[] = [];
  const changes = perform(db, registry, person, request, now, (step) => {
    rows.push(...step.rows);
    lines.push(...describe(step));
  });
  return { changes, preview: { lines, before: stateBefore(rows) } satisfies Preview };
}

/** Really runs the actions, and takes everything back. So a preview cannot disagree with the rules. */
export function previewActions(
  db: Db,
  registry: Registry,
  person: Person,
  request: Request,
  describe: Describe,
  now = new Date(),
): Preview {
  const takeBack = new Error('Only a preview');
  let preview: Preview | undefined;
  try {
    db.transaction(() => {
      ({ preview } = performAndDescribe(db, registry, person, request, describe, now));
      throw takeBack;
    })();
  } catch (error) {
    if (error !== takeBack) throw error;
  }
  return preview!;
}

/** The actions would no longer do what was previewed. */
export class NotAsPreviewed extends Error {
  readonly lines: string[];
  constructor(lines: string[]) {
    super('Not as previewed');
    this.lines = lines;
  }
}

/** Runs the actions, and keeps the result only if it is exactly what was previewed. */
export function runAsPreviewed(
  db: Db,
  registry: Registry,
  person: Person,
  request: Request,
  expected: Preview,
  describe: Describe,
  now = new Date(),
): ChangeSummary[] {
  return db.transaction(() => {
    const { changes, preview } = performAndDescribe(db, registry, person, request, describe, now);
    const same = preview.before === expected.before && JSON.stringify(preview.lines) === JSON.stringify(expected.lines);
    if (!same) throw new NotAsPreviewed(preview.lines);
    return changes;
  })();
}
