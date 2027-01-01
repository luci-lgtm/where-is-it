// Reads and saves the drawings for the layout page. It answers only that page, on this laptop,
// and is not part of the app's server.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import { comparePlans, type AppPlace } from '../../shared/compare-plans.ts';
import { checkFloors, type FloorPlan, type PlannedPlace } from '../../shared/floor-plan.ts';
import { PlanError, readPlans, writePlans } from './plan-files.ts';
import { readApp } from './read-app.ts';

const HOSTS = ['localhost:5174', '127.0.0.1:5174'];
const LIMIT = 1_000_000; // two floors are a few kilobytes

class Refused extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface LayoutFiles {
  /** The folder holding the floor plan files. */
  plans: string;
  database: string | undefined;
}

/** Opened only to look: drawing works without a database, and never changes one. */
function appPlaces(path: string | undefined): AppPlace[] | undefined {
  if (!path) return undefined;
  try {
    const db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      return readApp(db);
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

const roomsOf = (floor: FloorPlan) => floor.places.filter((p) => p.kind === 'room');

/**
 * The editor leaves walls, doors, rooms and sizes as they are. A floor's name and a room may only
 * differ from the file where the app differs from it.
 */
function unlocked(next: FloorPlan, file: FloorPlan, app: AppPlace[] | undefined) {
  const fixed = ({ kind, order, size, walls, doors }: FloorPlan) => ({ kind, order, size, walls, doors });
  const drawnAs = (shape: PlannedPlace['shape']) => (p: PlannedPlace) => isDeepStrictEqual(p.shape, shape);
  const inApp = (p: AppPlace | undefined, shape: PlannedPlace['shape']) =>
    isDeepStrictEqual(p?.shape ?? undefined, shape);
  return (
    !isDeepStrictEqual(fixed(next), fixed(file)) ||
    (next.name !== file.name && !app?.some((p) => p.parent_id === null && p.name === next.name)) ||
    !roomsOf(next).every(
      (room) => roomsOf(file).some(drawnAs(room.shape)) || app?.some((p) => p.kind === 'room' && inApp(p, room.shape)),
    ) ||
    !roomsOf(file).every(
      (room) =>
        roomsOf(next).some(drawnAs(room.shape)) ||
        (app && room.id !== undefined && !inApp(app.find((p) => p.id === room.id), room.shape)),
    )
  );
}

async function body(request: IncomingMessage): Promise<{ version?: unknown; floors?: unknown }> {
  if (request.headers['content-type']?.split(';')[0]!.trim() !== 'application/json') {
    throw new Refused(415, 'invalid_input', 'Send the drawing as JSON');
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > LIMIT) throw new Refused(400, 'invalid_input', 'The drawing is too large');
    parts.push(part);
  }
  try {
    return Object(JSON.parse(Buffer.concat(parts).toString()));
  } catch {
    throw new Refused(400, 'invalid_input', 'That is not valid JSON');
  }
}

export function layoutService({ plans, database }: LayoutFiles) {
  /** With what changed only in the app already taken over. Writes nothing. */
  function drawings(floors: FloorPlan[], version: string) {
    const app = appPlaces(database);
    if (!app) return { version, floors, undrawn: [], conflicts: [], app: 'missing' };
    const { floors: merged, undrawn, conflicts } = comparePlans(floors, app);
    return { version, floors: merged, undrawn, conflicts, app: 'ready' };
  }

  async function save(request: IncomingMessage) {
    const { version, floors } = await body(request);
    if (!Array.isArray(floors) || floors.length !== 2) {
      throw new Refused(400, 'invalid_input', 'Send both floors');
    }
    const current = readPlans(plans);
    if (version !== current.version) {
      throw new Refused(409, 'changed_elsewhere', 'The drawings changed elsewhere. Reload the page.');
    }
    const checked = checkFloors(floors);
    if (checked.problems.length) throw new PlanError(checked.problems);
    const app = appPlaces(database);
    checked.floors.forEach((floor, i) => {
      if (unlocked(floor, current.floors[i]!, app)) {
        throw new Refused(400, 'invalid_input', `The walls, doors, rooms and size of ${floor.name} cannot be changed`);
      }
    });
    return drawings(checked.floors, writePlans(plans, checked.floors));
  }

  async function answer(request: IncomingMessage) {
    const { host, origin } = request.headers;
    // Any website open in this browser can send requests to this laptop.
    if (!host || !HOSTS.includes(host) || (origin !== undefined && !HOSTS.some((h) => origin === `http://${h}`))) {
      throw new Refused(403, 'not_allowed', 'Only the layout page on this computer may do this');
    }
    if (request.method === 'GET') {
      const { floors, version } = readPlans(plans);
      return drawings(floors, version);
    }
    if (request.method === 'PUT') return save(request);
    throw new Refused(404, 'not_found', 'There is nothing here');
  }

  return async function handle(request: IncomingMessage, response: ServerResponse) {
    let status = 200;
    let result: unknown;
    try {
      result = await answer(request);
    } catch (error) {
      if (error instanceof Refused) {
        status = error.status;
        result = { error: { code: error.code, message: error.message, details: error.details } };
      } else if (error instanceof PlanError) {
        status = 400;
        result = { error: { code: 'invalid_input', message: error.message, details: error.problems } };
      } else {
        console.error(error);
        status = 500;
        result = { error: { code: 'failed', message: 'The drawings could not be read or saved' } };
      }
    }
    response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(result));
  };
}
