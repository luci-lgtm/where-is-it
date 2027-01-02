import { useEffect, useState } from 'react';
import type { ClaudeConnection, ClaudeConnections } from '../../../shared/actions.ts';
import { api } from '../data/api.ts';

const APPS = { claude: 'Claude (claude.ai)', claude_code: 'Claude Code' };

const day = (at: string) => new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });

export function ClaudeSettings() {
  const [claude, setClaude] = useState<ClaudeConnections>();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const failed = (failure: Error) => setError(failure.message);
  const load = () => api<ClaudeConnections>('/api/claude').then(setClaude, failed);
  useEffect(() => {
    void load();
    // Connecting happens in another window; show it on return.
    const returned = () => void load();
    window.addEventListener('focus', returned);
    return () => window.removeEventListener('focus', returned);
  }, []);

  async function copy() {
    setError('');
    try {
      await navigator.clipboard.writeText(claude!.address);
      setCopied(true);
    } catch {
      setError('It could not be copied. Select the address and copy it yourself.');
    }
  }

  async function disconnect(connection: ClaudeConnection) {
    if (!confirm(`Disconnect ${APPS[connection.client]}?`)) return;
    setError('');
    await api(`/api/claude/${connection.id}`, undefined, 'DELETE').catch(failed);
    await load();
  }

  return (
    <section className="card">
      <h2>Claude</h2>
      <p className="muted">Ask Claude where things are, or tell it what changed.</p>
      <p className="notice">
        What Claude reads here, and what you write to it, leaves the house and is processed by Anthropic. The AI input in
        this app stays on the laptop.
      </p>
      {claude && (
        <>
          <div className="copy">
            <label>
              Address for Claude
              <input readOnly value={claude.address} onFocus={(e) => e.target.select()} />
            </label>
            <button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <ol className="steps">
            <li>In Claude on the web, open the settings for connectors and add a custom connector.</li>
            <li>Paste the address, then press Connect.</li>
            <li>Sign in with the Google account you use here, and press Allow.</li>
          </ol>
          <p className="muted">It then works in Claude on your phone too.</p>
          <h3>Connected to your account</h3>
          <ul className="list">
            {claude.connections.length === 0 && <li className="empty">Nothing yet.</li>}
            {claude.connections.map((connection) => (
              <li key={connection.id} className="row">
                <span className="item-text">
                  <strong>{APPS[connection.client]}</strong>
                  <span className="muted">since {day(connection.created_at)}</span>
                </span>
                <button onClick={() => void disconnect(connection)}>Disconnect</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
