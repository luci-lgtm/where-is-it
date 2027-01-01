import { openStream } from './api.ts';
import { lostLaptop, sync } from './store.ts';

const SILENCE_MS = 45_000; // the server says something every 20 seconds
const RETRY_MS = 3_000;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
  });

/** Reads one connection until it ends or goes quiet. */
async function listen(signal: AbortSignal) {
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), SILENCE_MS);
  try {
    const reader = (await openStream(AbortSignal.any([signal, silence.signal]))).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), SILENCE_MS);
      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split('\n\n');
      buffer = messages.pop()!; // the unfinished one
      for (const message of messages) {
        if (message.startsWith('data: ')) await sync(JSON.parse(message.slice(6)).revision);
      }
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Follows changes made by anyone, until the returned function is called. */
export function followChanges() {
  const stop = new AbortController();
  void (async () => {
    while (!stop.signal.aborted) {
      await listen(stop.signal).catch(() => {
        if (!stop.signal.aborted) lostLaptop();
      });
      await wait(RETRY_MS, stop.signal);
    }
  })();
  return () => stop.abort();
}
