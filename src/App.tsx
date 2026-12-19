import { useEffect, useState } from 'react';
import { Canvas } from './canvas/Canvas';
import { Sidebar } from './sidebar/Sidebar';
import { useApp } from './store';
import { applyTheme, initialTheme, saveTheme, type Theme } from './lib/theme';

const SIDEBAR_KEY = 'boxline:ui:sidebar';

function readSidebarPref(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) !== 'closed';
  } catch {
    return true;
  }
}

export function App() {
  const [open, setOpen] = useState(readSidebarPref);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const saveError = useApp((s) => s.saveError);

  useEffect(() => applyTheme(theme), [theme]);

  const setSidebar = (v: boolean) => {
    setOpen(v);
    try {
      window.localStorage.setItem(SIDEBAR_KEY, v ? 'open' : 'closed');
    } catch {
      /* a preference, not a diagram: fine to lose */
    }
  };

  return (
    <div className="app">
      <Sidebar open={open} onCollapse={() => setSidebar(false)} />
      <main className="main">
        <Canvas
          sidebarOpen={open}
          onOpenSidebar={() => setSidebar(true)}
          theme={theme}
          onToggleTheme={() => {
            const next = theme === 'dark' ? 'light' : 'dark';
            saveTheme(next);
            setTheme(next);
          }}
        />
        {saveError && (
          <div className="save-error" role="alert">
            {saveError}
          </div>
        )}
      </main>
    </div>
  );
}
