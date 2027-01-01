import { useEffect, useState } from 'react';
import { dismissUndo, undoLast, useStore } from '../data/store.ts';

export function UndoBar() {
  const { undo } = useStore();
  const [failure, setFailure] = useState('');

  useEffect(() => {
    if (!undo) return;
    setFailure('');
    const timer = setTimeout(dismissUndo, 10_000);
    return () => clearTimeout(timer);
  }, [undo]);

  useEffect(() => {
    if (!failure) return;
    const timer = setTimeout(() => setFailure(''), 10_000);
    return () => clearTimeout(timer);
  }, [failure]);

  if (failure) {
    return (
      <div className="toast attention" role="alert">
        <span>{failure}</span>
      </div>
    );
  }
  if (!undo?.length) return null;
  return (
    <div className="toast" role="status">
      <span>{undo.map((c) => c.summary).join('. ')}</span>
      <button onClick={() => undoLast().catch((error: Error) => setFailure(error.message))}>Undo</button>
    </div>
  );
}
