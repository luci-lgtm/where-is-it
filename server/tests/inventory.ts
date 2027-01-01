import { setup } from './helpers.ts';

/** A signed-in owner who can run the real actions. */
export async function inventory(options: Parameters<typeof setup>[0] = {}) {
  const context = await setup(options);
  const headers = context.authorised();
  const send = (...actions: object[]) =>
    context.app.inject({ method: 'POST', url: '/api/actions', headers, payload: { source: 'manual', actions } });

  /** Runs actions that must succeed; returns the change ids. */
  async function run(...actions: object[]): Promise<number[]> {
    const response = await send(...actions);
    if (response.statusCode !== 200) throw new Error(response.body);
    return response.json().changes.map((c: { id: number }) => c.id);
  }

  const undo = (change: number) =>
    context.app.inject({ method: 'POST', url: `/api/changes/${change}/undo`, headers });
  const all = (table: string) => context.db.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as any[];
  const id = (table: string, name: string) =>
    (context.db.prepare(`SELECT id FROM ${table} WHERE name = ?`).get(name) as { id: number }).id;
  const snapshot = async () => (await context.app.inject({ url: '/api/snapshot', headers })).json();

  /** Floor 1 › Kitchen › Cupboard, and the cabin. */
  async function house() {
    await run({ type: 'place.create', kind: 'level', name: 'Floor 1' });
    await run({ type: 'place.create', kind: 'room', name: 'Kitchen', parent_id: id('place', 'Floor 1') });
    await run({ type: 'place.create', kind: 'furniture', name: 'Cupboard', parent_id: id('place', 'Kitchen') });
    await run({ type: 'place.create', kind: 'cabin', name: 'Cabin' });
    return {
      floor: id('place', 'Floor 1'),
      kitchen: id('place', 'Kitchen'),
      cupboard: id('place', 'Cupboard'),
      cabin: id('place', 'Cabin'),
    };
  }

  return { ...context, headers, send, run, undo, all, id, snapshot, house };
}
