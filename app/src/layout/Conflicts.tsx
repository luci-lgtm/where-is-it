// What was changed both here and in the app. The map cannot be updated until each one is chosen.
import type { Conflict } from '../../../shared/compare-plans.ts';

interface Props {
  conflicts: Conflict[];
  onChoose: (conflict: Conflict, side: 'app' | 'drawing') => void;
}

export function Conflicts({ conflicts, onChoose }: Props) {
  if (!conflicts.length) return null;
  return (
    <section className="layout-choices" aria-label="Conflicts">
      <h2>Changed here and in the app</h2>
      {conflicts.map((conflict) => (
        <div key={`${conflict.id}-${conflict.field}`} role="group" aria-label={conflict.place}>
          <p className="notice">
            {conflict.floor}: {conflict.place}: {conflict.text}.
          </p>
          <div className="toolbar">
            <button onClick={() => onChoose(conflict, 'app')}>Keep the app’s</button>
            <button onClick={() => onChoose(conflict, 'drawing')}>Keep the drawing’s</button>
          </div>
        </div>
      ))}
    </section>
  );
}
