export type Theme = 'light' | 'dark';

export const THEME_KEY = 'boxline:ui:theme';

/** The saved choice, or the system's preference the first time. */
export function initialTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* fall through to the system preference */
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/** Remember an explicit choice; until there is one, the system preference is followed. */
export function saveTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* a preference, not a diagram: fine to lose */
  }
}

/** The drawing colours the current theme resolves to, for export. */
export function drawingColors(): { ink: string; paper: string } {
  const css = getComputedStyle(document.documentElement);
  return {
    ink: css.getPropertyValue('--ink').trim() || '#000',
    paper: css.getPropertyValue('--paper').trim() || '#fff',
  };
}
