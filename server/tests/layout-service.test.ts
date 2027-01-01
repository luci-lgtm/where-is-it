import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/db.ts';
import { layoutService } from '../src/layout-service.ts';
import { samplePlan } from './sample-plan.ts';

const disk = vi.hoisted(() => ({ full: false }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  return {
    ...fs,
    renameSync: (from: string, to: string) => {
      if (disk.full) throw new Error('No space left on device');
      fs.renameSync(from, to);
    },
  };
});

const folders: string[] = [];
const servers: Server[] = [];
afterEach(() => {
  disk.full = false;
  for (const server of servers.splice(0)) server.close();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});

interface Options {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

/** The service on invented floors, called as the page would. */
async function service(database = 'missing') {
  const folder = mkdtempSync(join(tmpdir(), 'layout-'));
  folders.push(folder);
  writeFileSync(join(folder, 'floor-0.json'), JSON.stringify(samplePlan()));
  writeFileSync(join(folder, 'floor-1.json'), JSON.stringify({ ...samplePlan(), name: 'Floor 2' }));
  if (database === 'ready') openDatabase(join(folder, 'house.db')).close();

  const handle = layoutService({ plans: folder, database: join(folder, 'house.db') });
  const server = createServer((req, res) => handle(req, res));
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;

  const call = ({ method = 'GET', headers = {}, body }: Options = {}) =>
    new Promise<{ status: number; body: any }>((done, fail) => {
      const sent = request(
        { host: '127.0.0.1', port, path: '/api/layout', method, headers: { host: 'localhost:5174', ...headers } },
        (response) => {
          let text = '';
          response.on('data', (part) => (text += part));
          response.on('end', () => done({ status: response.statusCode!, body: JSON.parse(text) }));
        },
      );
      sent.on('error', fail);
      sent.end(body);
    });
  const save = (body: unknown, headers: Record<string, string> = {}) =>
    call({ method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const onDisk = () => ['floor-0.json', 'floor-1.json'].map((file) => readFileSync(join(folder, file), 'utf8'));
  return { folder, call, save, onDisk };
}

const withBox = (floors: any[]) => {
  floors[0].places[0].places.push({
    name: 'Box',
    kind: 'furniture',
    type: 'box',
    shape: [[300, 300], [350, 300], [350, 350], [300, 350]],
  });
  return floors;
};

describe('the layout service', () => {
  it('reads both floors, without a database', async () => {
    const { call } = await service();
    const { status, body } = await call();
    expect(status).toBe(200);
    expect(body.floors.map((f: any) => f.name)).toEqual(['Floor 1', 'Floor 2']);
    expect(body).toMatchObject({ app: 'missing', undrawn: [], conflicts: [] });
    expect(body.version).toEqual(expect.any(String));
  });

  it('says when the database is there', async () => {
    const { call } = await service('ready');
    expect((await call()).body.app).toBe('ready');
  });

  it('saves both floors and returns them', async () => {
    const { call, save, folder } = await service();
    const { body } = await call();
    const saved = await save({ version: body.version, floors: withBox(body.floors) });
    expect(saved.status).toBe(200);
    expect(saved.body.version).not.toBe(body.version);
    expect((await call()).body).toEqual(saved.body);
    expect(saved.body.floors[0].places[0].places.at(-1).name).toBe('Box');
    expect(readdirSync(folder)).toEqual(['floor-0.json', 'floor-1.json']);
  });

  it('refuses to save over files that changed elsewhere', async () => {
    const { call, save, onDisk } = await service();
    const { body } = await call();
    await save({ version: body.version, floors: withBox(structuredClone(body.floors)) });
    const before = onDisk();
    const late = await save({ version: body.version, floors: body.floors });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('changed_elsewhere');
    expect(onDisk()).toEqual(before);
  });

  it('answers only its own address and page', async () => {
    const { call, save, onDisk } = await service();
    const { body } = await call();
    const before = onDisk();
    for (const host of ['evil.example', 'localhost:3000', '192.168.1.5:5174']) {
      expect((await call({ headers: { host } })).status).toBe(403);
    }
    expect((await call({ headers: { host: '127.0.0.1:5174' } })).status).toBe(200);
    expect((await call({ headers: { origin: 'http://localhost:5174' } })).status).toBe(200);
    for (const origin of ['https://evil.example', 'http://localhost:5173', 'null']) {
      const refused = await save({ version: body.version, floors: withBox(structuredClone(body.floors)) }, { origin });
      expect(refused.status).toBe(403);
      expect(refused.body.error.code).toBe('not_allowed');
    }
    expect(onDisk()).toEqual(before);
  });

  it('accepts only JSON', async () => {
    const { call, save } = await service();
    const { body } = await call();
    const form = await save({ version: body.version, floors: body.floors }, { 'content-type': 'text/plain' });
    expect(form.status).toBe(415);
    const broken = await call({ method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{' });
    expect(broken.status).toBe(400);
    expect((await save({ version: body.version })).status).toBe(400);
    expect((await call({ method: 'DELETE' })).status).toBe(404);
  });

  it('names the floor and place of an invalid drawing', async () => {
    const { call, save, onDisk } = await service();
    const { body } = await call();
    const before = onDisk();
    body.floors[1].places[0].places[1].name = 'cupboard';
    const refused = await save({ version: body.version, floors: body.floors });
    expect(refused.status).toBe(400);
    expect(refused.body.error.details).toEqual([
      { floor: 'Floor 2', place: 'Kitchen › cupboard', reason: expect.stringContaining('same name') },
    ]);
    expect(onDisk()).toEqual(before);
  });

  it.each([
    ['walls', (floor: any) => floor.walls.pop()],
    ['doors', (floor: any) => (floor.doors[0][0] = [600, 210])],
    ['size', (floor: any) => (floor.size = [1100, 800])],
    ['a room’s shape', (floor: any) => (floor.places[0].shape[0] = [10, 10])],
    ['the rooms', (floor: any) => floor.places.pop()],
    ['the floor’s name', (floor: any) => (floor.name = 'Attic')],
  ])('refuses to change %s', async (_what, change) => {
    const { call, save, onDisk } = await service();
    const { body } = await call();
    const before = onDisk();
    change(body.floors[0]);
    const refused = await save({ version: body.version, floors: body.floors });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('invalid_input');
    expect(onDisk()).toEqual(before);
  });

  it('keeps the last drawing when a save is interrupted', async () => {
    const { call, save, onDisk, folder } = await service();
    const { body } = await call();
    const before = onDisk();
    disk.full = true;
    const failed = await save({ version: body.version, floors: withBox(body.floors) });
    expect(failed.status).toBe(500);
    expect(onDisk()).toEqual(before);
    expect(readdirSync(folder)).toEqual(['floor-0.json', 'floor-1.json']);
  });
});
