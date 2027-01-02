import { useState, type FormEvent } from 'react';
import type { Person, Snapshot } from '../../../shared/actions.ts';
import { AssistantSettings } from '../components/AssistantSettings.tsx';
import { ClaudeSettings } from '../components/ClaudeSettings.tsx';
import { Notifications } from '../components/Notifications.tsx';
import type { PlaceTarget } from '../components/PlaceForm.tsx';
import { signOut } from '../data/api.ts';
import { turnOff } from '../data/notifications.ts';
import { run } from '../data/store.ts';

export function Settings({ data, person, onPlace }: { data: Snapshot; person: Person; onPlace: (t: PlaceTarget) => void }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const save = (action: object) => {
    setError('');
    return run([action]).then(
      () => true,
      (failure: Error) => (setError(failure.message), false),
    );
  };

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await save({ type: 'person.add', email })) setEmail('');
  }

  function remove(other: Person) {
    const message = other.id === person.id ? 'Remove your own access?' : `Remove access for ${other.email}?`;
    if (confirm(message)) void save({ type: 'person.remove', id: other.id });
  }

  return (
    <>
      <section className="card">
        <h2>Floors and cabin</h2>
        <ul className="list">
          {data.places
            .filter((p) => p.parent_id === null)
            .map((p) => (
              <li key={p.id}>
                <a className="row" href={`#/place/${p.id}`}>
                  <strong>{p.name}</strong>
                  <span aria-hidden="true">›</span>
                </a>
              </li>
            ))}
        </ul>
        <button onClick={() => onPlace({ parentId: null })}>Add a floor or cabin</button>
      </section>
      <Notifications />
      <AssistantSettings />
      <ClaudeSettings />
      <section className="card">
        <h2>Who has access</h2>
        <ul className="list">
          {data.people.map((other) => (
            <li key={other.id} className="row">
              <span className="item-text">
                <strong>{other.name ?? other.email}</strong>
                {other.name && <span className="muted">{other.email}</span>}
              </span>
              {data.people.length > 1 && <button onClick={() => remove(other)}>Remove</button>}
            </li>
          ))}
        </ul>
        <form onSubmit={add}>
          <label>
            Google address
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button>Give access</button>
        </form>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </section>
      <button className="wide" onClick={() => void turnOff().finally(signOut)}>
        Sign out
      </button>
    </>
  );
}
