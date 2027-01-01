import { describe, expect, it } from 'vitest';
import { createSearch, similarNames } from '../../shared/search.ts';

const THINGS = (
  'stapler hammer screwdriver batteries candles towel blanket pillow charger cable scissors notebook ' +
  'envelope flashlight thermometer bandage detergent sponge bucket broom spaghetti flour sugar coffee ' +
  'biscuits tomatoes lentils vinegar honey cereal paintbrush ladder extension adapter helmet gloves ' +
  'umbrella suitcase backpack blender toaster kettle saucepan colander grater whisk ornament garland ' +
  'fertilizer trowel sandpaper wrench pliers drill bulbs fuses napkins matches shampoo toothpaste'
).split(' ');
const KINDS = (
  'red blue green yellow black white large small spare old new wooden metal plastic glass winter ' +
  'summer kitchen garden travel kids guest office holiday heavy light round square folding electric ' +
  'cotton wool steel rubber'
).split(' ');

const items = THINGS.flatMap((thing) => KINDS.map((kind) => `${kind} ${thing}`))
  .slice(0, 2000)
  .map((name, i) => ({ id: i + 1, name, tags: '' }));

// A fixed sequence, so that the test gives the same result every time.
let seed = 7;
const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;

function typo(word: string): string {
  const at = 1 + random(word.length - 2);
  const edits = [
    word.slice(0, at) + word.slice(at + 1), // missing letter
    word.slice(0, at) + 'x' + word.slice(at + 1), // wrong letter
    word.slice(0, at) + 'e' + word.slice(at), // extra letter
    word.slice(0, at) + word[at + 1] + word[at] + word.slice(at + 2), // swapped letters
  ];
  return edits[random(4)]!;
}

describe('search', () => {
  const search = createSearch(items);
  const foundInTop3 = (queries: { id: number; query: string }[]) =>
    queries.filter(({ id, query }) => search(query).slice(0, 3).includes(id)).length / queries.length;
  const sample = () => Array.from({ length: 300 }, () => items[random(items.length)]!);

  it('finds the item despite one typo (SC-002)', () => {
    const queries = sample().map(({ id, name }) => {
      const [kind, thing] = name.split(' ') as [string, string];
      return { id, query: `${kind} ${typo(thing)}` };
    });
    expect(foundInTop3(queries)).toBeGreaterThanOrEqual(0.95);
  });

  it('finds the item from an unfinished word (SC-002)', () => {
    const queries = sample().map(({ id, name }) => {
      const [kind, thing] = name.split(' ') as [string, string];
      return { id, query: `${kind} ${thing.slice(0, Math.max(4, thing.length - 3))}` };
    });
    expect(foundInTop3(queries)).toBeGreaterThanOrEqual(0.95);
  });

  it('answers within a second with 2,000 items, including building the index (SC-003)', () => {
    const start = performance.now();
    createSearch(items)('red staplr');
    expect(items).toHaveLength(2000);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('ignores diacritics and matches tags', () => {
    const find = createSearch([{ id: 1, name: 'Brânză', tags: 'lactate' }]);
    expect(find('branza')).toEqual([1]);
    expect(find('BRÂN')).toEqual([1]);
    expect(find('lactate')).toEqual([1]);
  });

  it('finds "stapler" from "stap" and "stpler"', () => {
    const find = createSearch([{ id: 1, name: 'Stapler', tags: '' }, { id: 2, name: 'Hammer', tags: '' }]);
    expect(find('stap')).toEqual([1]);
    expect(find('stpler')).toEqual([1]);
  });

  it('flags names that look like the same thing', () => {
    const existing = ['Spaghetti', 'Milk', 'Egg', 'Screwdriver'].map((name) => ({ name }));
    const similar = (name: string) => similarNames(name, existing).map((p) => p.name);
    expect(similar('Spagheti')).toEqual(['Spaghetti']);
    expect(similar('Eggs')).toEqual(['Egg']);
    expect(similar('screw driver')).toEqual(['Screwdriver']);
    expect(similar('Bread')).toEqual([]);
    expect(similar('Tea')).toEqual([]);
  });
});
