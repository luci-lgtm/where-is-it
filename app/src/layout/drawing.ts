// The drawing being edited: loading, saving, undo, and finding places in it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Conflict, Undrawn } from '../../../shared/compare-plans.ts';
import { checkFloors, type FloorPlan, type PlannedPlace, type PlanProblem, type PlaceType } from '../../../shared/floor-plan.ts';
import { roomUnder } from '../../../shared/geometry.ts';
import { normalise } from '../../../shared/search.ts';

/** A place with a key of its own: new places have no id yet. The key is never saved. */
export type Place = Omit<PlannedPlace, 'places'> & { key: number; places: Place[] };
export type Floor = Omit<FloorPlan, 'places'> & { places: Place[] };

export const types: Record<PlaceType, { label: string; width: number; depth: number }> = {
  cabinet: { label: 'Cabinet', width: 80, depth: 60 },
  shelves: { label: 'Shelf unit', width: 80, depth: 30 },
  wardrobe: { label: 'Wardrobe', width: 120, depth: 60 },
  drawers: { label: 'Drawer unit', width: 60, depth: 50 },
  fridge: { label: 'Fridge', width: 60, depth: 65 },
  box: { label: 'Box', width: 50, depth: 50 },
};

let lastKey = 0;
export const newKey = () => ++lastKey;

const keyed = (places: PlannedPlace[]): Place[] =>
  places.map((place) => ({ ...place, key: newKey(), places: keyed(place.places) }));

/** The floors as they are written to the files. */
const asFiles = (floors: Floor[]) => JSON.stringify(floors, (name, value) => (name === 'key' ? undefined : value));

export interface Found {
  place: Place;
  /** From the room down. */
  parents: Place[];
}

export function everything(places: Place[], parents: Place[] = []): Found[] {
  return places.flatMap((place) => [{ place, parents }, ...everything(place.places, [...parents, place])]);
}

export const find = (floor: Floor, key: number | undefined) =>
  everything(floor.places).find(({ place }) => place.key === key);

/** Replaces one place, or removes it when `edit` returns null. */
export function editPlace(floor: Floor, key: number, edit: (place: Place) => Place | null): Floor {
  const walk = (places: Place[]): Place[] => {
    let changed = false;
    const next = places.flatMap((place) => {
      let result: Place | null = place;
      if (place.key === key) result = edit(place);
      else {
        const inside = walk(place.places);
        if (inside !== place.places) result = { ...place, places: inside };
      }
      changed ||= result !== place;
      return result ? [result] : [];
    });
    return changed ? next : places;
  };
  const places = walk(floor.places);
  return places === floor.places ? floor : { ...floor, places };
}

/** The name as given, or else numbered from 2 until no place beside it is called that. */
export function freeName(beside: Place[], name: string) {
  const taken = new Set(beside.map((place) => normalise(place.name)));
  const base = name.replace(/ \d+$/, '');
  let free = name;
  for (let i = 2; taken.has(normalise(free)); i++) free = `${base} ${i}`;
  return free;
}

export const rooms = (floor: Floor) => floor.places.filter((place) => place.kind === 'room' && place.shape);

export function roomAt(floor: Floor, shape: NonNullable<Place['shape']>): Place | undefined {
  const all = rooms(floor);
  const index = roomUnder(shape, all.map((room) => room.shape!));
  return index === undefined ? undefined : all[index];
}

/**
 * Draws a place the app already has, keeping its id and name. Furniture goes into `into` with the
 * given shape and brings its drawers along; a drawer or shelf is only listed.
 */
export function drawUndrawn(
  floors: Floor[],
  item: Undrawn,
  undrawn: Undrawn[],
  { into, key, shape }: { into: number; key: number; shape?: NonNullable<Place['shape']> },
): Floor[] {
  const drawn = (id: number) => floors.some((floor) => everything(floor.places).some(({ place }) => place.id === id));
  const brought: Undrawn[] = [];
  const placeOf = (it: Undrawn, own: number): Place => ({
    key: own,
    id: it.id,
    name: it.name,
    kind: it.kind,
    places: undrawn
      .filter((inside) => inside.parent_id === it.id && inside.kind === 'compartment' && !drawn(inside.id))
      .map((inside) => (brought.push(inside), placeOf(inside, newKey()))),
  });
  const place = { ...placeOf(item, key), ...(shape && { shape }) };
  return floors.map((floor) => {
    if (!find(floor, into)) return floor;
    const next = editPlace(floor, into, (parent) => ({ ...parent, places: [...parent.places, place] }));
    // Records how the app has it now, so that a later change there is noticed.
    if (!next.synced) return next;
    const known = new Set(floors.flatMap((f) => (f.synced ?? []).map((record) => record.id)));
    const records = [item, ...brought]
      .filter(({ id }) => !known.has(id))
      .map(({ id, parent_id, name }) => ({ id, parent_id, name }));
    return { ...next, synced: [...next.synced, ...records] };
  });
}

export function moveToRoom(floor: Floor, key: number, roomKey: number): Floor {
  const found = find(floor, key);
  if (!found) return floor;
  const without = editPlace(floor, key, () => null);
  return editPlace(without, roomKey, (room) => ({ ...room, places: [...room.places, found.place] }));
}

/** After a move: furniture that was in the room under it stays in the room under it. */
export function followRoom(floor: Floor, key: number, from: NonNullable<Place['shape']>): Floor {
  const found = find(floor, key);
  if (!found?.place.shape || found.parents.length !== 1) return floor;
  const room = found.parents[0]!;
  const next = roomAt(floor, found.place.shape);
  if (!next || next.key === room.key || roomAt(floor, from)?.key !== room.key) return floor;
  return moveToRoom(floor, key, next.key);
}

interface History {
  past: Floor[][];
  present: Floor[];
  future: Floor[][];
  saved: Floor[];
  version: string;
  /** As of the last load or save. */
  undrawn: Undrawn[];
  conflicts: Conflict[];
  /** Changes with the same step as the one before are undone together. */
  step?: string;
}

interface Answer {
  version: string;
  floors: FloorPlan[];
  undrawn: Undrawn[];
  conflicts: Conflict[];
  error?: { code: string; message: string; details?: PlanProblem[] };
}

async function call(options?: RequestInit): Promise<Answer> {
  const response = await fetch('/api/layout', options);
  const answer = (await response.json()) as Answer;
  if (!response.ok) throw Object.assign(new Error(answer.error!.message), { code: answer.error!.code });
  return answer;
}

export function useDrawing() {
  const [history, setHistory] = useState<History>();
  const [error, setError] = useState<{ code?: string; message: string }>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    call().then(
      ({ floors, version, undrawn, conflicts }) => {
        const present = floors.map((floor) => ({ ...floor, places: keyed(floor.places) }));
        setHistory({ past: [], present, future: [], saved: present, version, undrawn, conflicts });
      },
      (failed) => setError(failed),
    );
  }, []);

  /** One step to undo, whether it changes one floor or both. */
  const changeAll = useCallback((edit: (floors: Floor[]) => Floor[], step?: string) => {
    setHistory((h) => {
      if (!h) return h;
      const present = edit(h.present);
      if (present.every((floor, i) => floor === h.present[i])) return h;
      const same = step !== undefined && step === h.step;
      return { ...h, present, past: same ? h.past : [...h.past, h.present], future: [], step };
    });
  }, []);

  const change = useCallback(
    (index: number, edit: (floor: Floor) => Floor, step?: string) =>
      changeAll((floors) => floors.with(index, edit(floors[index]!)), step),
    [changeAll],
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (!h?.past.length) return h;
      const present = h.past.at(-1)!;
      return { ...h, present, past: h.past.slice(0, -1), future: [h.present, ...h.future], step: undefined };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (!h?.future.length) return h;
      const [present, ...future] = h.future;
      return { ...h, present: present!, past: [...h.past, h.present], future, step: undefined };
    });
  }, []);

  async function save() {
    if (!history) return;
    const { present, version } = history;
    setSaving(true);
    setError(undefined);
    try {
      const answer = await call({
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: `{"version":${JSON.stringify(version)},"floors":${asFiles(present)}}`,
      });
      const { version: next, undrawn, conflicts } = answer;
      setHistory((h) => h && { ...h, saved: present, version: next, undrawn, conflicts, step: undefined });
    } catch (failed) {
      setError(failed as Error);
    } finally {
      setSaving(false);
    }
  }

  const floors = history?.present;
  const problems = useMemo(() => (floors ? checkFloors(JSON.parse(asFiles(floors))).problems : []), [floors]);

  return {
    floors,
    problems,
    undrawn: history?.undrawn ?? [],
    conflicts: history?.conflicts ?? [],
    error,
    saving,
    dirty: history !== undefined && history.present !== history.saved,
    canUndo: Boolean(history?.past.length),
    canRedo: Boolean(history?.future.length),
    change,
    changeAll,
    undo,
    redo,
    save,
  };
}
