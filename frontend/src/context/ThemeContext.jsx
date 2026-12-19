import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

// Hex copies of the CSS variables in index.css, for places that need real
// colour strings (Leaflet styles, Recharts props).
const PALETTES = {
  dark: {
    ink: '#E7EEF2',
    paper: '#0A1116',
    panel: '#101A21',
    raise: '#17242E',
    river: '#243642',
    slate: '#8EA2AE',
  },
  light: {
    ink: '#1D2A33',
    paper: '#EEF1F0',
    panel: '#FFFFFF',
    raise: '#F6F8F7',
    river: '#CCD8DD',
    slate: '#5A6D77',
  },
};

const ThemeContext = createContext(null);

function readInitialTheme() {
  try {
    const saved = window.localStorage.getItem('hw-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // storage unavailable, fall through
  }
  return 'dark';
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readInitialTheme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('hw-theme', theme);
    } catch {
      // ignore
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', PALETTES[theme].paper);
  }, [theme]);

  const toggle = useCallback(
    () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    [],
  );

  const value = useMemo(
    () => ({ theme, toggle, colors: PALETTES[theme] }),
    [theme, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
}
