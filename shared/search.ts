import MiniSearch from 'minisearch';

/** A name without case, diacritics or extra spaces. Equal keys mean "the same name". */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SearchDocument {
  id: number;
  name: string;
  tags: string;
}

/** Finds products despite typos, missing diacritics and unfinished words. */
export function createSearch(documents: SearchDocument[]) {
  const index = new MiniSearch<SearchDocument>({
    fields: ['name', 'tags'],
    processTerm: (term) => normalise(term) || null,
    searchOptions: {
      boost: { name: 3 },
      prefix: true,
      // Two edits from five letters up, so that swapped letters are still found.
      fuzzy: (term) => (term.length >= 5 ? 2 : term.length === 4 ? 1 : false),
      maxFuzzy: 2,
      combineWith: 'AND',
    },
  });
  index.addAll(documents);
  return (query: string): number[] => index.search(query).map((result) => result.id as number);
}

/** Letters to add, remove, change or swap to turn one text into the other. */
function distance(a: string, b: string): number {
  let previous: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        next[j] = Math.min(next[j]!, previous[j - 2]! + 1);
      }
    }
    previous = row;
    row = next;
  }
  return row[b.length]!;
}

/** Names that are probably the same thing, spelled differently. A person decides. */
export function similarNames<T extends { name: string }>(name: string, existing: T[]): T[] {
  const compact = (value: string) => normalise(value).replaceAll(' ', '');
  const wanted = compact(name);
  return existing.filter((candidate) => {
    const other = compact(candidate.name);
    const length = Math.max(wanted.length, other.length);
    const allowed = length >= 8 ? 2 : length >= 4 ? 1 : 0;
    return Math.abs(wanted.length - other.length) <= allowed && distance(wanted, other) <= allowed;
  });
}
