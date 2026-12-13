import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Kenya Konnect UI design-system themes (see KENYA_KONNECT_UI_DESIGN_PLAN.md).
 * Dark: deep navy/charcoal, lavender-muted surfaces, electric-blue accent.
 * Light: cool white, frosted surfaces, pale lavender, royal blue accent.
 * The welcome/auth flow intentionally stays on its own always-dark brand
 * palette (`brandColors`) and does not consume this context.
 */

export type ThemeMode = 'dark' | 'light';

export type AppTheme = {
  mode: ThemeMode;
  bg: string;
  header: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderSoft: string;
  text: string;
  textMuted: string;
  textDim: string;
  accent: string;
  accentSoft: string;
  lavender: string;
  onAccent: string;
  success: string;
  warn: string;
  danger: string;
  off: string;
  shadowOpacity: number;
  scrim: string;
};

export const darkTheme: AppTheme = {
  mode: 'dark',
  bg: '#070B14',
  header: '#0D1424',
  surface: 'rgba(255,255,255,0.06)',
  surfaceMuted: '#141C31',
  border: 'rgba(255,255,255,0.11)',
  borderSoft: 'rgba(255,255,255,0.07)',
  text: '#F4F7FF',
  textMuted: '#A7B4CC',
  textDim: '#6E7FA3',
  accent: '#4C8DFF',
  accentSoft: '#8FB4FF',
  lavender: '#A9A3E3',
  onAccent: '#06122B',
  success: '#35D49A',
  warn: '#F2C14E',
  danger: '#FF6B6B',
  off: '#5A6A74',
  shadowOpacity: 0.32,
  scrim: 'rgba(2,6,16,0.62)',
};

export const lightTheme: AppTheme = {
  mode: 'light',
  bg: '#E9EEF7',
  header: '#FFFFFF',
  surface: 'rgba(255,255,255,0.78)',
  surfaceMuted: '#DFE6F5',
  border: 'rgba(20,40,80,0.13)',
  borderSoft: 'rgba(20,40,80,0.08)',
  text: '#0D1B33',
  textMuted: '#52637E',
  textDim: '#8494B0',
  accent: '#2F6BFF',
  accentSoft: '#7AA5FF',
  lavender: '#6D6AE0',
  onAccent: '#FFFFFF',
  success: '#178A5C',
  warn: '#B07D10',
  danger: '#D64545',
  off: '#8494B0',
  shadowOpacity: 0.14,
  scrim: 'rgba(13,27,51,0.36)',
};

const STORAGE_KEY = 'kenya_konnect_theme_mode';

type ThemeContextValue = {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => Promise<void>;
  toggleMode: () => Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: darkTheme,
  mode: 'dark',
  setMode: async () => {},
  toggleMode: async () => {},
});

export function ThemeProvider({children}: {children: React.ReactNode}) {
  const [mode, setModeState] = useState<ThemeMode>('dark');

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (saved === 'light' || saved === 'dark') setModeState(saved);
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback(async (next: ThemeMode) => {
    setModeState(next);
    try { await AsyncStorage.setItem(STORAGE_KEY, next); } catch { /* persistence is best-effort */ }
  }, []);

  const toggleMode = useCallback(async () => {
    await setMode(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setMode]);

  const value = useMemo<ThemeContextValue>(() => ({
    theme: mode === 'dark' ? darkTheme : lightTheme,
    mode,
    setMode,
    toggleMode,
  }), [mode, setMode, toggleMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): AppTheme {
  return useContext(ThemeContext).theme;
}

export function useThemeMode(): ThemeContextValue {
  return useContext(ThemeContext);
}
