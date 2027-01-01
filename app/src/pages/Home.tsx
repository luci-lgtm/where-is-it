import type { Snapshot } from '../../../shared/actions.ts';
import { ExpiresSoon } from '../components/ExpiresSoon.tsx';
import { placeChain } from '../data/store.ts';

export function Home({ data, onAddPlace }: { data: Snapshot; onAddPlace: () => void }) {
  const levels = data.places.filter((p) => p.parent_id === null);
  const count = (levelId: number) =>
    data.stock.filter((s) => placeChain(data.places, s.place_id)[0]?.id === levelId).length;

  if (!levels.length) {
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
      {levels.map((level) => (
        <a key={level.id} className="card level" href={`#/place/${level.id}`}>
          <h2>{level.name}</h2>
          <span className="muted">
            {data.places.filter((p) => p.parent_id === level.id).length} places inside · {count(level.id)} items
          </span>
        </a>
      ))}
      <button onClick={onAddPlace}>Add a floor or cabin</button>
    </>
  );
}
