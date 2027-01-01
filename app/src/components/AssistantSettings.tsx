import { useEffect, useState } from 'react';
import type { AssistantStatus } from '../../../shared/assistant.ts';
import { api } from '../data/api.ts';
import { run } from '../data/store.ts';

export function AssistantSettings() {
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [error, setError] = useState('');

  const load = () =>
    api<AssistantStatus>('/api/assistant/models').then(setStatus, (failure: Error) => setError(failure.message));
  useEffect(() => void load(), []);

  async function choose(value: string) {
    setError('');
    await run([{ type: 'setting.update', key: 'model', value }]).catch((failure: Error) => setError(failure.message));
    await load();
  }

  return (
    <section className="card">
      <h2>AI input</h2>
      <p role="status">
        {!status
          ? 'Checking…'
          : status.ready
            ? 'Ready. The model runs on the laptop.'
            : status.models.length
              ? 'The chosen model is not on the laptop. Choose another.'
              : 'Off. Everything else works without it.'}
      </p>
      {status && status.models.length > 0 && (
        <label>
          AI model
          <select value={status.models.includes(status.model) ? status.model : ''} onChange={(e) => void choose(e.target.value)}>
            {!status.models.includes(status.model) && <option value="">Choose a model</option>}
            {status.models.map((model) => (
              <option key={model}>{model}</option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
