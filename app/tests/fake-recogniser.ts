// A pretend speech recogniser that a browser test drives.
interface Fake {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  ended: '' | 'stop' | 'abort';
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
declare global {
  interface Window {
    heard: Fake[];
  }
}

/** Installed before the page loads, in place of the browser's recogniser. */
export function fakeRecogniser() {
  window.heard = [];
  class FakeRecognition {
    ended = '';
    onend: (() => void) | null = null;
    start() {
      window.heard.push(this as unknown as Fake);
    }
    stop() {
      this.ended = 'stop';
    }
    abort() {
      this.ended = 'abort';
    }
  }
  Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
}
