import { randomToken } from './session.ts';

const MAX_PENDING = 500;

/** Short-lived values kept in memory, single-use unless only peeked at. */
export function oneTimeStore<T>(lifetimeMs: number, now: () => Date) {
  const items = new Map<string, { value: T; expires: number }>();
  return {
    add(value: T): string {
      // The sign-in page is public: never let it fill the memory.
      if (items.size >= MAX_PENDING) items.delete(items.keys().next().value!);
      const key = randomToken();
      items.set(key, { value, expires: now().getTime() + lifetimeMs });
      return key;
    },
    /** Reads a value and keeps it, for those that may be used again. */
    peek(key: string): T | undefined {
      const item = items.get(key);
      return item && item.expires > now().getTime() ? item.value : undefined;
    },
    take(key: string): T | undefined {
      const item = items.get(key);
      items.delete(key);
      return item && item.expires > now().getTime() ? item.value : undefined;
    },
  };
}
