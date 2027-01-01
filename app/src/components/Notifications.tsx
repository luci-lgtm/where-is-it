import { useEffect, useState } from 'react';
import { api } from '../data/api.ts';
import { isOn, supported, turnOff, turnOn } from '../data/notifications.ts';

export function Notifications() {
  const [key, setKey] = useState<string | null>();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supported) return;
    const failed = (failure: Error) => setError(failure.message);
    api<{ key: string | null }>('/api/push/key').then((r) => setKey(r.key), failed);
    isOn().then(setOn, failed);
  }, []);

  function toggle() {
    setBusy(true);
    setError('');
    (on ? turnOff() : turnOn(key!))
      .then(
        () => setOn(!on),
        (failure: Error) => setError(failure.message),
      )
      .finally(() => setBusy(false));
  }

  return (
    <section className="card">
      <h2>Notifications</h2>
      <p className="muted">Food about to expire, and what runs low.</p>
      {!supported ? (
        <p>
          This browser cannot receive them. On an iPhone, add the app to the home screen first (Share, then “Add to Home
          Screen”) and open it from there.
        </p>
      ) : key === null ? (
        <p>Notifications are not set up on the laptop yet.</p>
      ) : (
        <button disabled={busy || key === undefined} onClick={toggle}>
          {on ? 'Turn off on this device' : 'Turn on on this device'}
        </button>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
