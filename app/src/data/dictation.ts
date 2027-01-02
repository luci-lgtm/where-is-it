// The browser's own speech recognition. Its maker may receive the audio; the app never does.

export type DictationLanguage = 'ro-RO' | 'en-US';

// TypeScript's DOM library does not describe the recogniser.
interface Recogniser {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const recogniser = (): (new () => Recogniser) | undefined => {
  const browser = window as { SpeechRecognition?: new () => Recogniser; webkitSpeechRecognition?: new () => Recogniser };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
};

export const canDictate = () => Boolean(recogniser());

const STORED = 'where-is-it.dictation';

/** The language chosen on this device, else the browser's if it is one of the two. */
export function readLanguage(): DictationLanguage {
  try {
    const saved = localStorage.getItem(STORED);
    if (saved === 'ro-RO' || saved === 'en-US') return saved;
  } catch {
    // Storage refused: the browser's language decides.
  }
  return navigator.language.toLowerCase().startsWith('ro') ? 'ro-RO' : 'en-US';
}

export function saveLanguage(language: DictationLanguage) {
  try {
    localStorage.setItem(STORED, language);
  } catch {
    // The choice lasts until the sheet closes.
  }
}

const NOTHING_HEARD = 'I heard nothing. Tap the microphone and try again.';
const STOPPED = 'Dictation stopped. Tap the microphone to try again.';
const REFUSED = 'Allow the microphone for this site in your browser settings, or type instead.';
const MESSAGES: Record<string, string> = {
  'not-allowed': REFUSED,
  'service-not-allowed': REFUSED,
  'audio-capture': 'No microphone was found.',
  'no-speech': NOTHING_HEARD,
  network: 'Dictation needs a connection. You can still type.',
  'language-not-supported': 'This browser cannot dictate in that language.',
};

export const TEXT_FULL = 'The text is full, so the rest was left out.';

export interface Listening {
  /** Stops the microphone; the words already spoken still arrive. */
  stop(): void;
  /** Stops the microphone; nothing more is reported. */
  cancel(): void;
}

/** Listens for one phrase. `onText` gets everything heard so far; `onEnd` is called once. */
export function listen(language: DictationLanguage, onText: (heard: string) => void, onEnd: (message: string) => void): Listening {
  let heard = '';
  let asked = false;
  let recognition: Recogniser | undefined;

  function detach() {
    if (recognition) recognition.onresult = recognition.onerror = recognition.onend = null;
  }
  function end(message: string) {
    detach();
    onEnd(message);
  }

  try {
    recognition = new (recogniser()!)();
    recognition.lang = language;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.onresult = (event) => {
      heard = Array.from(event.results, (result) => result[0]!.transcript).join('').trim();
      onText(heard);
    };
    recognition.onerror = ({ error }) => end(error === 'aborted' ? '' : (MESSAGES[error] ?? STOPPED));
    recognition.onend = () => end(heard || asked ? '' : NOTHING_HEARD);
    recognition.start();
  } catch {
    // After the caller has the controls, as every other end is.
    queueMicrotask(() => end(STOPPED));
  }

  return {
    stop() {
      asked = true;
      recognition?.stop();
    },
    cancel() {
      detach();
      recognition?.abort();
    },
  };
}
