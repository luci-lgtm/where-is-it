// Puts a floor plan file into the database. Importing a corrected file again updates the drawing.
// docker compose run --rm --no-deps -v ./house-plans:/house-plans:ro server \
//   node server/src/import-plan.ts /house-plans/floor-0.json
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import type { ChangeSummary, Person } from '../../shared/actions.ts';
import { floorPlan, type FloorPlan } from '../../shared/floor-plan.ts';
import { normalise } from '../../shared/search.ts';
import { Recorder, type Row } from './actions/recorder.ts';
import { saveChange } from './actions/run.ts';
import { openDatabase, type Db } from './db.ts';

/**
 * Places are matched by name inside their parent, so they keep their contents. Places that are not
 * in the file stay too, without a shape. Returns null when nothing is different.
 */
export function importPlan(db: Db, input: unknown, person: Person, now = new Date()): ChangeSummary | null {
  const file = floorPlan.parse(input);
  return db.transaction(() => {
    const record = new Recorder(db);
    const find = db.prepare('SELECT * FROM place WHERE ifnull(parent_id, 0) = ? AND name_key = ?');
    const drawn = new Set<number>();

    function put(place: { name: string; kind: string }, parentId: number | null, drawing: Row): number {
      const key = normalise(place.name);
      const existing = find.get(parentId ?? 0, key) as (Row & { id: number }) | undefined;
      if (!existing) {
        return record.insert('place', { parent_id: parentId, kind: place.kind, name: place.name, name_key: key, ...drawing });
      }
      if (parentId === null && existing.kind !== place.kind) {
        throw new Error(`${place.name} is already there as a ${existing.kind}, not a ${place.kind}`);
      }
      if (Object.keys(drawing).some((column) => existing[column] !== drawing[column])) {
        record.update('place', existing.id, drawing);
      }
      return existing.id;
    }

    function putAll(places: FloorPlan['places'], parentId: number) {
      for (const place of places) {
        const id = put(place, parentId, { shape: place.shape ? JSON.stringify(place.shape) : null });
        drawn.add(id);
        putAll(place.places, id);
      }
    }

    const { size, walls, doors, order } = file;
    const levelId = put(file, null, { plan: JSON.stringify({ size, walls, doors }), sort_order: order });
    putAll(file.places, levelId);

    const old = db
      .prepare(
        `WITH RECURSIVE inside (id) AS (
           VALUES (?) UNION SELECT place.id FROM place JOIN inside ON place.parent_id = inside.id
         ) SELECT id FROM place WHERE shape IS NOT NULL AND id IN (SELECT id FROM inside)`,
      )
      .all(levelId) as { id: number }[];
    for (const { id } of old) if (!drawn.has(id)) record.update('place', id, { shape: null });

    if (!record.rows.length) return null;
    return saveChange(
      { db, person, now, record },
      { source: 'manual', action: 'plan.import', summary: `Imported the floor plan of ${file.name}` },
    );
  })();
}

function main(path: string | undefined) {
  if (!path) throw new Error('Name the floor plan file to import');
  const db = openDatabase(process.env.DB_PATH || 'where-is-it.db');
  try {
    const owner = db
      .prepare('SELECT id, email, name, picture_url FROM person ORDER BY email = ? DESC, id LIMIT 1')
      .get((process.env.OWNER_EMAIL ?? '').trim().toLowerCase()) as Person | undefined;
    if (!owner) throw new Error('Start the server once first, so that the owner exists');
    const change = importPlan(db, JSON.parse(readFileSync(path, 'utf8')), owner);
    console.log(change?.summary ?? 'Nothing to change');
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  try {
    main(process.argv[2]);
  } catch (error) {
    console.error(error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message);
    process.exitCode = 1;
  }
}
