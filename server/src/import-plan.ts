// Brings the app's map up to date with the drawings in HOUSE_PLANS.
// docker compose run --rm map             shows what would change, and a code
// docker compose run --rm map apply CODE  applies exactly that
import { createHash } from 'node:crypto';
import type { ChangeSummary, Person } from '../../shared/actions.ts';
import {
  comparePlans,
  updatedDrawings,
  type AppPlace,
  type Change,
  type Comparison,
  type Conflict,
} from '../../shared/compare-plans.ts';
import type { FloorPlan } from '../../shared/floor-plan.ts';
import { normalise } from '../../shared/search.ts';
import { Recorder, type Row } from './actions/recorder.ts';
import { saveChange } from './actions/run.ts';
import { openDatabase, type Db } from './db.ts';
import { PlanError, readPlans, writePlans } from './plan-files.ts';
import { readApp } from './read-app.ts';

const STALE = 'The drawing or the app changed since the preview. Preview it again.';
const UNSAVED = 'The map was updated, but the drawings could not be saved. Run the preview again.';

/** A refusal whose message is all the owner needs. */
class Stop extends Error {}

/** Conflicts first: a problem may only come from one. */
function refuse({ conflicts, problems }: Comparison) {
  if (conflicts.length) {
    const line = ({ floor, place, text }: Conflict) => `${floor}: ${place}: ${text}`;
    throw new Stop([...conflicts.map(line), 'Choose in the layout page, then save'].join('\n'));
  }
  if (problems.length) throw new PlanError(problems);
}

/** Of the files and the app's places. Stock is left out, so that using the app does not change it. */
function codeOf(version: string, app: AppPlace[]) {
  const places = app.map(({ items: _items, ...place }) => place);
  return createHash('sha256').update(JSON.stringify([version, places])).digest('hex').slice(0, 8);
}

function write(record: Recorder, { changes }: Comparison) {
  const text = (value: unknown) => (value === null ? null : JSON.stringify(value));
  const of = <T extends Change['type']>(type: T) => changes.filter((c): c is Extract<Change, { type: T }> => c.type === type);

  // Names are given up first, so that places can swap them and new ones can take them.
  const changed = [...new Set([...of('rename'), ...of('move')].map((change) => change.node))];
  for (const { id } of changed) record.update('place', id!, { name_key: `\u0001${id}` });
  for (const { node } of of('add')) {
    const values: Row = {
      parent_id: node.parent?.id ?? null,
      kind: node.kind,
      name: node.name,
      name_key: normalise(node.name),
      shape: text(node.shape),
    };
    if (!node.parent) Object.assign(values, { plan: text(node.plan), sort_order: node.order });
    node.id = record.insert('place', values);
  }
  // After the additions, which may be what something moves into.
  for (const node of changed) {
    record.update('place', node.id!, {
      parent_id: node.parent?.id ?? null,
      name: node.name,
      name_key: normalise(node.name),
    });
  }
  for (const { node } of of('redraw')) {
    record.update(
      'place',
      node.id!,
      node.parent ? { shape: text(node.shape) } : { plan: text(node.plan), sort_order: node.order },
    );
  }
  for (const { id } of of('remove')) record.update('place', id, { shape: null });
}

/**
 * Applies the drawings in one transaction and one history entry. Also returns the drawings as the
 * files should now be. With a code, applies only what was previewed under it.
 */
export function updateMap(
  db: Db,
  floors: FloorPlan[],
  person: Person,
  now = new Date(),
  previewed?: { code: string; version: string },
): { change: ChangeSummary | null; floors: FloorPlan[] } {
  return db
    .transaction(() => {
      const app = readApp(db);
      if (previewed && codeOf(previewed.version, app) !== previewed.code) throw new Stop(STALE);
      const comparison = comparePlans(floors, app);
      refuse(comparison);
      const record = new Recorder(db);
      write(record, comparison);
      const change = record.rows.length
        ? saveChange({ db, person, now, record }, { source: 'manual', action: 'plan.import', summary: 'Updated the house map' })
        : null;
      return { change, floors: updatedDrawings(comparison.floors, comparison.nodes) };
    })
    .immediate();
}

const HEADINGS = ['Add', 'Rename', 'Move', 'Redraw', 'Take off the map (stays in the app)', 'Update the drawing'] as const;

function preview(db: Db, folder: string): string {
  const { floors, version } = readPlans(folder);
  const app = readApp(db);
  const comparison = comparePlans(floors, app);
  refuse(comparison);

  const lines: Record<(typeof HEADINGS)[number], string[]> = {
    Add: [],
    Rename: [],
    Move: [],
    Redraw: [],
    'Take off the map (stays in the app)': [],
    'Update the drawing': comparison.outOfDate,
  };
  for (const change of comparison.changes) {
    if (change.type === 'add') lines.Add.push(`${change.path} (${change.node.kind})`);
    else if (change.type === 'rename') lines.Rename.push(`${change.path} → ${change.to}`);
    else if (change.type === 'move') lines.Move.push(`${change.path} → ${change.to}`);
    else if (change.type === 'redraw') lines.Redraw.push(change.path);
    else {
      const items = change.items ? `, ${change.items} ${change.items === 1 ? 'item' : 'items'}` : '';
      lines['Take off the map (stays in the app)'].push(change.path + items);
    }
  }
  const listed = HEADINGS.filter((heading) => lines[heading].length).map(
    (heading) => `${heading}\n${lines[heading].map((line) => `  ${line}`).join('\n')}`,
  );
  if (!listed.length) return 'Nothing to change';
  return `${listed.join('\n')}\n\nTo apply exactly this: docker compose run --rm map apply ${codeOf(version, app)}`;
}

function apply(db: Db, folder: string, code: string, person: Person, save: typeof writePlans): string {
  const { floors, version } = readPlans(folder);
  const updated = updateMap(db, floors, person, new Date(), { code, version });
  try {
    // Not over a drawing saved in the meantime.
    if (readPlans(folder).version !== version) throw new Stop(UNSAVED);
    save(folder, updated.floors);
  } catch {
    throw new Stop(UNSAVED);
  }
  return 'Updated the house map';
}

/** The command, without the process around it. */
export function run(
  args: string[],
  { db, folder, ownerEmail, save = writePlans }: { db: Db; folder: string; ownerEmail?: string; save?: typeof writePlans },
): { code: number; output: string } {
  try {
    if (!args.length) return { code: 0, output: preview(db, folder) };
    const [command, code] = args;
    if (command !== 'apply' || !code || args.length > 2) {
      throw new Stop('Run it without arguments to preview, or with: apply CODE');
    }
    const owner = db
      .prepare('SELECT id, email, name, picture_url FROM person ORDER BY email = ? DESC, id LIMIT 1')
      .get((ownerEmail ?? '').trim().toLowerCase()) as Person | undefined;
    if (!owner) throw new Stop('Start the server once first, so that the owner exists');
    return { code: 0, output: apply(db, folder, code, owner, save) };
  } catch (error) {
    return { code: 1, output: (error as Error).message };
  }
}

if (import.meta.main) {
  const { DB_PATH, HOUSE_PLANS, OWNER_EMAIL } = process.env;
  const db = openDatabase(DB_PATH || 'where-is-it.db');
  try {
    const result = run(process.argv.slice(2), { db, folder: HOUSE_PLANS || 'house-plans', ownerEmail: OWNER_EMAIL });
    if (result.code) console.error(result.output);
    else console.log(result.output);
    process.exitCode = result.code;
  } finally {
    db.close();
  }
}
