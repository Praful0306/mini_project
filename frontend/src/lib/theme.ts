import * as React from 'react'

export type ThemeMode = 'dark' | 'light'

const STORAGE_KEY = 'dermaai:theme'

export function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Ignore storage read errors
  }
  return 'dark'
}

export function applyThemeToDom(theme: ThemeMode): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Ignore storage write errors
  }
}

export function useThemeMode(): [ThemeMode, () => void, React.Dispatch<React.SetStateAction<ThemeMode>>] {
  const [theme, setTheme] = React.useState<ThemeMode>(getInitialTheme)

  React.useEffect(() => {
    applyThemeToDom(theme)
  }, [theme])

  const toggleTheme = React.useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  return [theme, toggleTheme, setTheme]
}
