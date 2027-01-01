import { useEffect } from 'react';
import { refresh, useStore } from '../data/store.ts';

export function ConnectionBanner() {
  const { unreachable } = useStore();

  useEffect(() => {
    if (!unreachable) return;
    const timer = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(timer);
  }, [unreachable]);

  if (!unreachable) return null;
  return (
    <div className="banner" role="alert">
      <span>The laptop is not responding. Nothing new is being saved.</span>
      <button onClick={() => void refresh()}>Retry</button>
    </div>
  );
}
