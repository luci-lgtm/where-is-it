import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { Person } from '../../shared/actions.ts';
import { Assistant } from './components/Assistant.tsx';
import { BottomBar, PAGES } from './components/BottomBar.tsx';
import { ConnectionBanner } from './components/ConnectionBanner.tsx';
import { ItemForm, type ItemTarget } from './components/ItemForm.tsx';
import { PlaceForm, type PlaceTarget } from './components/PlaceForm.tsx';
import { SearchBar } from './components/SearchBar.tsx';
import { UndoBar } from './components/UndoBar.tsx';
import { currentPerson, finishSignIn, hasSession, onSignedOut } from './data/api.ts';
import { followChanges } from './data/live.ts';
import { refresh, useStore } from './data/store.ts';
import { History } from './pages/History.tsx';
import { Home } from './pages/Home.tsx';
import { Items } from './pages/Items.tsx';
import { Place } from './pages/Place.tsx';
import { Shopping } from './pages/Shopping.tsx';
import { Settings } from './pages/Settings.tsx';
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
  const [item, setItem] = useState<ItemTarget | null>(null);
  const [assistant, setAssistant] = useState(false);
  const [placeTarget, setPlaceTarget] = useState<PlaceTarget | null>(null);
  const { data } = useStore();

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

  // Load, follow everyone's changes, and reload when the app comes back into view.
  const signedIn = state.status === 'signed-in';
  useEffect(() => {
    if (!signedIn) return;
    void refresh();
    const stopFollowing = followChanges();
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopFollowing();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn]);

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

  const { person } = state;
  const [path = '', query] = route.split('?');
  const [section, sectionId] = path.split('/');
  const placeId = section === 'place' ? Number(sectionId) : undefined;
  const page = PAGES.find((p) => p.route === path);
  const title =
    placeId !== undefined
      ? (data?.places.find((p) => p.id === placeId)?.name ?? 'Place')
      : path === 'settings'
        ? 'Settings'
        : (page ?? PAGES[0]).label;

  function content() {
    if (!data) return <p className="loading wide">Loading…</p>;
    if (placeId !== undefined) {
      const highlight = Number(new URLSearchParams(query).get('item')) || undefined;
      return <Place key={placeId} data={data} placeId={placeId} highlight={highlight} onOpen={setItem} onPlace={setPlaceTarget} />;
    }
    if (path === 'settings') return <Settings data={data} person={person} onPlace={setPlaceTarget} />;
    if (path === 'items') return <Items data={data} onOpen={setItem} />;
    if (path === 'shopping') return <Shopping data={data} />;
    if (path === 'history') return <History data={data} />;
    return <Home data={data} onAddPlace={() => setPlaceTarget({ parentId: null })} />;
  }

  return (
    <div className="frame">
      <ConnectionBanner />
      <header>
        <h1>{title}</h1>
        <a className="profile" href="#/settings" title={`Settings for ${person.email}`}>
          {person.picture_url ? <img src={person.picture_url} alt="" /> : person.email[0]!.toUpperCase()}
          <span className="visually-hidden">Settings</span>
        </a>
      </header>
      {data && <SearchBar data={data} onOpen={setItem} />}
      <main>{content()}</main>
      <UndoBar />
      <BottomBar route={path} onAdd={() => data && setItem({ placeId })} onAssistant={() => data && setAssistant(true)} />
      {data && item && <ItemForm data={data} target={item} onClose={() => setItem(null)} />}
      {data && assistant && <Assistant data={data} onClose={() => setAssistant(false)} />}
      {data && placeTarget && <PlaceForm data={data} target={placeTarget} onClose={() => setPlaceTarget(null)} />}
    </div>
  );
}
