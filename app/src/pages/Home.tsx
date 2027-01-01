import { useState } from 'react';
import type { Place, Snapshot } from '../../../shared/actions.ts';
import { ExpiresSoon } from '../components/ExpiresSoon.tsx';
import { HouseMap } from '../components/HouseMap.tsx';
import { placeChain } from '../data/store.ts';

/** Kept while the app is open, so that coming back shows the same floor. */
let lastLevelId: number | undefined;

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function LevelMap({ data, level }: { data: Snapshot; level: Place }) {
  const inside = data.places.filter((p) => p.parent_id === level.id).length;
  const items = data.stock.filter((s) => placeChain(data.places, s.place_id)[0]?.id === level.id).length;
  return (
    <>
      <HouseMap places={data.places} level={level} />
      <a className="row" href={`#/place/${level.id}`}>
        <span className="item-text">
          <strong>{level.name}</strong>
          <span className="muted">
            {counted(inside, 'place', 'places')} inside · {counted(items, 'item', 'items')}
          </span>
        </span>
        <span aria-hidden="true">›</span>
      </a>
    </>
  );
}

export function Home({ data, onAddPlace }: { data: Snapshot; onAddPlace: () => void }) {
  const levels = data.places.filter((p) => p.kind === 'level');
  const cabins = data.places.filter((p) => p.kind === 'cabin');
  const [levelId, setLevelId] = useState(lastLevelId);
  const level = levels.find((p) => p.id === levelId) ?? levels[0];

  if (!levels.length && !cabins.length) {
    return (
      <section className="card">
        <h2>Start with your floors</h2>
        <p>Add each floor and the cabin. Then add rooms, furniture and drawers inside them.</p>
        <button className="primary" onClick={onAddPlace}>
          Add a floor or cabin
        </button>
      </section>
    );
  }
  return (
    <>
      <ExpiresSoon data={data} />
      {level && (
        <section className="level-map">
          {levels.length > 1 && (
            <div className="chips">
              {levels.map((p) => (
                <button key={p.id} aria-pressed={p.id === level.id} onClick={() => setLevelId((lastLevelId = p.id))}>
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <LevelMap data={data} level={level} />
        </section>
      )}
      {cabins.map((cabin) => (
        <section key={cabin.id} className="level-map">
          <LevelMap data={data} level={cabin} />
        </section>
      ))}
      <button className="wide" onClick={onAddPlace}>
        Add a floor or cabin
      </button>
    </>
  );
}
