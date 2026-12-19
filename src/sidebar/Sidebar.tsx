import { useState } from 'react';
import { appStore, useApp } from '../store';

interface Props {
  open: boolean;
  onCollapse(): void;
}

/** Pages, newest activity first, the way a chat app lists conversations. */
export function Sidebar({ open, onCollapse }: Props) {
  const index = useApp((s) => s.index);
  const activeId = useApp((s) => s.activeId);
  const [renaming, setRenaming] = useState<string | null>(null);

  const st = appStore.getState();

  return (
    <aside className={`sidebar${open ? '' : ' collapsed'}`} aria-hidden={!open}>
      <div className="sidebar-inner">
        <div className="sidebar-head">
          <span className="brand">
            <svg width="18" height="18" viewBox="0 0 32 32" aria-hidden="true">
              <rect x="3" y="3" width="12" height="9" fill="none" stroke="currentColor" strokeWidth="2.5" />
              <rect x="17" y="20" width="12" height="9" fill="none" stroke="currentColor" strokeWidth="2.5" />
              <path d="M9 12v12h6" fill="none" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            Boxline
          </span>
          <button type="button" className="icon-btn" onClick={() => st.newPage()} title="New page">
            +
          </button>
          <button type="button" className="icon-btn" onClick={onCollapse} title="Hide pages">
            «
          </button>
        </div>
        <ul className="pages">
          {index.map((m) => (
            <li
              key={m.id}
              className={`page-row${m.id === activeId ? ' active' : ''}`}
              onClick={() => renaming !== m.id && st.switchPage(m.id)}
              onDoubleClick={() => setRenaming(m.id)}
              title="Click to open, double-click to rename"
            >
              {renaming === m.id ? (
                <RenameInput
                  name={m.name}
                  onDone={(name) => {
                    setRenaming(null);
                    if (name !== null && name !== m.name) st.renamePage(m.id, name);
                  }}
                />
              ) : (
                <span className="page-name">{m.name}</span>
              )}
              <button
                type="button"
                className="page-delete"
                title="Delete page"
                onClick={(e) => {
                  e.stopPropagation();
                  if (window.confirm(`Delete "${m.name}"? This cannot be undone.`)) st.deletePage(m.id);
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

function RenameInput({ name, onDone }: { name: string; onDone(name: string | null): void }) {
  const [value, setValue] = useState(name);
  const [finished, setFinished] = useState(false);
  const finish = (v: string | null) => {
    if (finished) return;
    setFinished(true);
    onDone(v);
  };
  return (
    <input
      className="page-rename"
      autoFocus
      value={value}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(value);
        else if (e.key === 'Escape') finish(null);
      }}
      onBlur={() => finish(value)}
    />
  );
}
