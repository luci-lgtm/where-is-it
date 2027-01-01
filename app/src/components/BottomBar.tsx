export const PAGES = [
  { route: '', label: 'Home', icon: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z' },
  { route: 'items', label: 'Items', icon: 'M4 5h16v4H4zm0 6h16v8H4zm5 2v2h6v-2z' },
  { route: 'shopping', label: 'Shopping', icon: 'M3 4h3l3 11h9l3-8H7M10 20h.01M17 20h.01' },
  { route: 'history', label: 'History', icon: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 4v4l3 2' },
] as const;

export function BottomBar({ route, onAdd, onAssistant }: { route: string; onAdd: () => void; onAssistant: () => void }) {
  const link = ({ route: target, label, icon }: (typeof PAGES)[number]) => (
    <a key={label} href={`#/${target}`} aria-current={route === target ? 'page' : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={icon} />
      </svg>
      <span>{label}</span>
    </a>
  );
  return (
    <nav className="bottom-bar" aria-label="Pages">
      {PAGES.slice(0, 2).map(link)}
      <div className="add-group">
        <button className="add" onClick={onAdd} aria-label="Add">
          +
        </button>
        <button className="add ai" onClick={onAssistant} aria-label="AI input">
          AI
        </button>
      </div>
      {PAGES.slice(2).map(link)}
    </nav>
  );
}
