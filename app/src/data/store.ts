import { useMemo, useSyncExternalStore } from 'react';
import type { ActionRequest, ChangeSummary, Place, Snapshot } from '../../../shared/actions.ts';
import { createSearch } from '../../../shared/search.ts';
import { api, ApiError, onSignedOut } from './api.ts';

interface State {
  data: Snapshot | null;
  unreachable: boolean;
  /** The last thing saved, which can still be undone. */
  undo: ChangeSummary[] | null;
}

let state: State = { data: null, unreachable: false, undo: null };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export const useStore = () =>
  useSyncExternalStore(
    (listener) => (listeners.add(listener), () => void listeners.delete(listener)),
    () => state,
  );

const isUnreachable = (error: unknown) => error instanceof ApiError && error.code === 'unreachable';

export async function refresh() {
  try {
    const data = await api<Snapshot>('/api/snapshot');
    // A slower, older answer must not replace a newer one.
    const stale = state.data !== null && data.revision < state.data.revision;
    set({ data: stale ? state.data : data, unreachable: false });
  } catch (error) {
    if (isUnreachable(error)) set({ unreachable: true });
  }
}

/** Called by the live stream: reloads only if something changed. */
export async function sync(revision: number) {
  if (state.data?.revision === revision) set({ unreachable: false });
  else await refresh();
}

export const lostLaptop = () => set({ unreachable: true });

/** Saves actions. Throws when nothing was saved, so that a form never looks successful. */
export async function run(actions: object[], source: ActionRequest['source'] = 'manual') {
  try {
    const { changes } = await api<{ changes: ChangeSummary[] }>('/api/actions', { source, actions });
    set({ undo: changes });
  } catch (error) {
    if (isUnreachable(error)) set({ unreachable: true });
    throw error;
  }
  await refresh();
}

export const dismissUndo = () => set({ undo: null });

/** Undoes one change from the history. */
export async function undoChange(id: number) {
  try {
    await api(`/api/changes/${id}/undo`, {});
    set({ undo: null });
  } finally {
    await refresh();
  }
}

export async function undoLast() {
  const changes = state.undo ?? [];
  set({ undo: null });
  try {
    // Newest first: later changes in a batch build on earlier ones.
    for (const change of [...changes].reverse()) await api(`/api/changes/${change.id}/undo`, {});
  } finally {
    await refresh();
  }
}

onSignedOut(() => set({ data: null, unreachable: false, undo: null }));

/** Names from the top floor down to the place itself. */
export function placeChain(places: Place[], id: number): Place[] {
  const chain: Place[] = [];
  let next = places.find((p) => p.id === id);
  while (next) {
    chain.unshift(next);
    const parent: number | null = next.parent_id;
    next = places.find((p) => p.id === parent);
  }
  return chain;
}

export const placePath = (places: Place[], id: number) =>
  placeChain(places, id)
    .map((p) => p.name)
    .join(', ');

export const tagNames = (data: Snapshot, ids: number[]) =>
  data.tags.filter((tag) => ids.includes(tag.id)).map((tag) => tag.name);

export function useSearch(data: Snapshot) {
  return useMemo(
    () => createSearch(data.products.map((p) => ({ id: p.id, name: p.name, tags: tagNames(data, p.tag_ids).join(' ') }))),
    [data],
  );
}
