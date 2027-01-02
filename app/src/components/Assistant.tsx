import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Snapshot } from '../../../shared/actions.ts';
import {
  canCreate, confusable, entriesOf, missing, needsEntry, needsPlace, needsQuantity, proposalActions,
  type Proposal, type ProposalKind,
} from '../../../shared/assistant.ts';
import { formatQuantity, UNIT_LABELS } from '../../../shared/format.ts';
import { api } from '../data/api.ts';
import { canDictate, listen, readLanguage, saveLanguage, TEXT_FULL, type Listening } from '../data/dictation.ts';
import { placePath, run } from '../data/store.ts';
import { PlaceSelect } from './PlaceSelect.tsx';
import { Sheet } from './Sheet.tsx';

/** The first answer after a pause waits for the model to load. */
export const ASSISTANT_MS = 90_000;

const TEXT_LIMIT = 1000;
const LANGUAGES = [['ro-RO', 'Română', 'ro'], ['en-US', 'English', 'en']] as const;

const TITLES: Record<ProposalKind, string> = {
  add: 'Put in stock',
  use: 'Use',
  set: 'Set the quantity',
  move: 'Move',
  set_expiry: 'Set expiry date',
  buy: 'Add to the shopping list',
  bought: 'Bought',
  delete: 'Delete the item',
};

/** Write or say what happened, check what was understood, confirm. */
export function Assistant({ data, onClose }: { data: Snapshot; onClose: () => void }) {
  const [text, setText] = useState('');
  const [proposals, setProposals] = useState<Proposal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dictation = canDictate();
  const [language, setLanguage] = useState(readLanguage);
  const [listening, setListening] = useState(false);
  const [micMessage, setMicMessage] = useState('');
  const session = useRef<Listening | null>(null);
  const microphone = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  /** Turns the microphone off and ignores anything it still had to say. */
  function silence() {
    session.current?.cancel();
    session.current = null;
    setListening(false);
  }

  function dictate() {
    if (session.current) return session.current.stop();
    const before = text;
    setMicMessage('');
    setListening(true);
    session.current = listen(
      language,
      (heard) => {
        const full = before && heard ? `${before.trimEnd()} ${heard}` : before || heard;
        setText(full.slice(0, TEXT_LIMIT));
        if (full !== before) setProposals(null);
        if (full.length > TEXT_LIMIT) {
          silence();
          setMicMessage(TEXT_FULL);
        }
      },
      (message) => {
        session.current = null;
        setListening(false);
        setMicMessage(message);
      },
    );
  }

  // Runs after the sheet has opened. The keyboard stays closed where the person can speak instead.
  useEffect(() => {
    (canDictate() ? microphone : box).current?.focus();
  }, []);

  // The microphone goes off when the sheet closes or the page leaves the screen.
  useEffect(() => {
    const hidden = () => document.hidden && silence();
    document.addEventListener('visibilitychange', hidden);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      session.current?.cancel();
    };
  }, []);

  // The model loads while the person is typing.
  useEffect(() => {
    api('/api/assistant/wake', {}, 'POST', ASSISTANT_MS).catch((failure: Error) => setError(failure.message));
  }, []);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'It did not work');
    }
    setBusy(false);
  }

  function understand(event: FormEvent) {
    event.preventDefault();
    silence();
    setProposals(null);
    void attempt(async () => {
      const answer = await api<{ proposals: Proposal[] }>('/api/assistant/interpret', { text }, 'POST', ASSISTANT_MS);
      setProposals(answer.proposals);
    });
  }

  const save = () =>
    attempt(async () => {
      await run(proposalActions(proposals!, data), 'assistant');
      onClose();
    });

  const change = (index: number, next: Proposal | null) =>
    setProposals((all) => all!.flatMap((p, i) => (i === index ? (next ?? []) : p)));

  return (
    <Sheet title="AI input" onClose={onClose}>
      <form onSubmit={understand}>
        <label>
          What happened?
          <textarea
            ref={box}
            required
            rows={3}
            maxLength={TEXT_LIMIT}
            value={text}
            onChange={(e) => (silence(), setText(e.target.value), setProposals(null))}
            placeholder="I put two litres of milk in the fridge, it expires on the 10th"
          />
        </label>
        {dictation && (
          <div className="dictation">
            <button type="button" ref={microphone} className={`mic ${listening ? 'listening' : ''}`} disabled={busy} onClick={dictate}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {listening ? (
                  <rect x="7" y="7" width="10" height="10" rx="1.5" />
                ) : (
                  <path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" />
                )}
              </svg>
              {listening ? 'Stop' : 'Dictate'}
            </button>
            <div className="chips" role="group" aria-label="Dictation language">
              {LANGUAGES.map(([code, name, lang]) => (
                <button
                  key={code}
                  type="button"
                  lang={lang}
                  aria-pressed={language === code}
                  disabled={listening}
                  onClick={() => (setLanguage(code), saveLanguage(code))}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        {dictation && (
          <p className="listening-status" role="status">
            {listening && 'Listening…'}
          </p>
        )}
        {micMessage && (
          <p className="notice" role="alert">
            {micMessage}
          </p>
        )}
        <p className="hint">
          {dictation
            ? 'Write or dictate in Romanian or English. When you dictate, your browser’s maker may receive the audio.'
            : 'Write in Romanian or English, or use the microphone on your keyboard.'}
        </p>
        {!proposals && (
          <button className="primary" disabled={busy}>
            {busy ? 'Reading…' : 'Continue'}
          </button>
        )}
      </form>
      {proposals?.length === 0 && <p role="status">I found nothing to change in that. Try saying it another way.</p>}
      {proposals && proposals.length > 0 && (
        <div className="proposals">
          <h3>Is this right?</h3>
          {proposals.map((proposal, index) => (
            <ProposalCard key={index} data={data} proposal={proposal} onChange={(next) => change(index, next)} />
          ))}
          <button className="primary" disabled={busy || proposals.some((p) => missing(p, data))} onClick={() => void save()}>
            {proposals.some((p) => p.kind === 'delete') ? 'Save and delete' : 'Save'}
          </button>
          <button onClick={onClose}>Cancel</button>
        </div>
      )}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </Sheet>
  );
}

function ProposalCard({ data, proposal, onChange }: { data: Snapshot; proposal: Proposal; onChange: (next: Proposal | null) => void }) {
  const { kind } = proposal;
  // Kept as typed, so that "0." can become "0.5".
  const [amount, setAmount] = useState(String(proposal.quantity / 1000));
  const product = data.products.find((p) => p.id === proposal.product_id);
  const entries = entriesOf(data.stock, proposal.product_id);
  const choices = product || proposal.is_new ? [] : confusable(proposal, data.products);
  const problem = missing(proposal, data);
  const set = (part: Partial<Proposal>) => onChange({ ...proposal, ...part });

  function choose(id: number | null) {
    const chosen = data.products.find((p) => p.id === id);
    const entry = chosen && needsEntry(kind) ? entriesOf(data.stock, chosen.id)[0] : undefined;
    set({
      product_id: chosen?.id ?? null,
      is_new: false,
      note: null,
      ...(chosen && { unit: chosen.unit, place_id: proposal.place_id ?? (canCreate(kind) ? chosen.last_place_id : null) }),
      entry_id: entry?.id ?? null,
    });
  }

  return (
    <fieldset className={`card proposal ${kind === 'delete' ? 'deleting' : ''}`}>
      <legend>{TITLES[kind]}</legend>
      {proposal.note && <p className="notice">{proposal.note}</p>}

      {product && (
        <div className="chosen">
          <strong>{product.name}</strong>
          <button type="button" onClick={() => choose(null)}>
            Change
          </button>
        </div>
      )}
      {!product && canCreate(kind) && (
        <label>
          New item
          <input maxLength={100} value={proposal.name} onChange={(e) => set({ name: e.target.value, product_choices: [], is_new: false })} />
        </label>
      )}
      {choices.length > 0 && (
        <div className="chips" role="group" aria-label="Did you mean">
          {choices.map((p) => (
            <button key={p.id} type="button" onClick={() => choose(p.id)}>
              {p.name}
            </button>
          ))}
          {canCreate(kind) && (
            <button type="button" onClick={() => set({ is_new: true })}>
              New: “{proposal.name}”
            </button>
          )}
        </div>
      )}
      {!product && !choices.length && data.products.length > 0 && (!canCreate(kind) || !proposal.name) && (
        <label>
          Item
          <select value="" onChange={(e) => choose(Number(e.target.value))}>
            <option value="">Choose an item</option>
            {data.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {needsEntry(kind) && entries.length > 0 && (
        <label>
          {kind === 'set_expiry' || kind === 'set' ? 'Which one' : 'From'}
          <select value={proposal.entry_id ?? ''} onChange={(e) => set({ entry_id: Number(e.target.value) })}>
            {entries.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {placePath(data.places, entry.place_id)} · {formatQuantity(entry.quantity, proposal.unit)}
                {entry.expires_on ? ` · expires ${entry.expires_on}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}

      {kind === 'delete' && product && (
        <>
          {entries.map((entry) => (
            <p key={entry.id}>
              {formatQuantity(entry.quantity, product.unit)} in {placePath(data.places, entry.place_id)}
            </p>
          ))}
          <p>The item, all its stock and its tags are deleted. You can undo this from History.</p>
        </>
      )}

      {needsQuantity(kind) && (
        <div className="amount">
          <label>
            Quantity{product && ` (${UNIT_LABELS[product.unit]})`}
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              value={amount}
              onChange={(e) => (setAmount(e.target.value), set({ quantity: Math.round(Number(e.target.value) * 1000) }))}
            />
          </label>
          {!product && (
            <label>
              Unit
              <select value={proposal.unit} onChange={(e) => set({ unit: e.target.value as Proposal['unit'] })}>
                {Object.entries(UNIT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {needsPlace(kind) && (
        <>
          <label>
            {kind === 'move' ? 'To' : 'Place'}
            <PlaceSelect places={data.places} value={proposal.place_id ?? ''} onChange={(id) => set({ place_id: id || null })} />
          </label>
          {proposal.place_id === null && proposal.place_choices.length > 0 && (
            <div className="chips" role="group" aria-label="Which place">
              {proposal.place_choices.map((id) => (
                <button key={id} type="button" onClick={() => set({ place_id: id })}>
                  {placePath(data.places, id)}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {(kind === 'add' || kind === 'bought' || kind === 'set_expiry') && (
        <label>
          Expiry date
          <input type="date" value={proposal.expires_on ?? ''} onChange={(e) => set({ expires_on: e.target.value || null })} />
        </label>
      )}
      {!product && canCreate(kind) && (
        <label className="check">
          <input type="checkbox" checked={proposal.is_food} onChange={(e) => set({ is_food: e.target.checked })} />
          This is food
        </label>
      )}
      {problem && <p className="hint">{problem}.</p>}
      <button type="button" className="danger" onClick={() => onChange(null)}>
        Leave this out
      </button>
    </fieldset>
  );
}
