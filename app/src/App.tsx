import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Person } from '../../shared/actions.ts';
import { BottomBar, PAGES } from './components/BottomBar.tsx';
import { currentPerson, finishSignIn, hasSession, onSignedOut, signOut } from './data/api.ts';
import { SignIn } from './pages/SignIn.tsx';

const subscribeHash = (listener: () => void) => {
  addEventListener('hashchange', listener);
  return () => removeEventListener('hashchange', listener);
};
const useRoute = () => useSyncExternalStore(subscribeHash, () => location.hash.replace(/^#\/?/, ''));

type State =
  | { status: 'loading' }
  | { status: 'signed-out'; error: string | null }
  | { status: 'offline' }
  | { status: 'signed-in'; person: Person };

export function App() {
  const route = useRoute();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    const error = await finishSignIn();
    if (!hasSession()) return setState({ status: 'signed-out', error });
    try {
      setState({ status: 'signed-in', person: await currentPerson() });
    } catch {
      // A refused session is already gone; otherwise the laptop cannot be reached.
      setState(hasSession() ? { status: 'offline' } : { status: 'signed-out', error: null });
    }
  }, []);

  useEffect(() => {
    void load();
    return onSignedOut(() => setState({ status: 'signed-out', error: null }));
  }, [load]);

  if (state.status === 'loading') return <p className="loading">Loading…</p>;
  if (state.status === 'signed-out') return <SignIn error={state.error} />;
  if (state.status === 'offline') {
    return (
      <main className="sign-in">
        <h1>The laptop is not responding</h1>
        <p>Check that it is on, connected to the internet and not asleep.</p>
        <button className="primary" onClick={() => void load()}>
          Try again
        </button>
      </main>
    );
  }

  const page = PAGES.find((p) => p.route === route) ?? PAGES[0];
  const { person } = state;
  return (
    <div className="frame">
      <header>
        <h1>{page.label}</h1>
        <button className="profile" onClick={() => void signOut()} title={`Sign out ${person.email}`}>
          {person.picture_url ? <img src={person.picture_url} alt="" /> : person.email[0]!.toUpperCase()}
          <span className="visually-hidden">Sign out</span>
        </button>
      </header>
      <main>
        <section className="card empty">
          <h2>Nothing here yet</h2>
          <p>You are signed in as {person.name ?? person.email}. Places and items come next.</p>
        </section>
        {adding && (
          <section className="card" role="status">
            <p>Adding items is not built yet.</p>
            <button onClick={() => setAdding(false)}>Close</button>
          </section>
        )}
      </main>
      <BottomBar route={page.route} onAdd={() => setAdding(true)} />
    </div>
  );
}
