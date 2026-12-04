export type Theme = 'green' | 'blue' | 'comfy' | 'light'

export const THEMES: readonly Theme[] = ['green', 'blue', 'comfy', 'light']

export const THEME_STORAGE_KEY = 'minimax.theme'

/** Settings dropdown labels (D8); the order matches THEMES. */
export const THEME_LABELS: ReadonlyArray<readonly [Theme, string]> = [
  ['green', '墨绿（默认）'],
  ['blue', '蓝色（Arco）'],
  ['comfy', 'Comfy 黄'],
  ['light', '亮色（Arco）'],
]

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value)
}

/** Any stored theme value that is not one of the four ids falls back to green. */
export function normalizeTheme(value: unknown): Theme {
  return isTheme(value) ? value : 'green'
}

/** Browser chrome (PWA / phone status bar) follows the theme ground: the dark
 *  themes share the Arco dark bg-1, light keeps the Arco gray-2 desk. This is
 *  the single owner — index.html only pins the first-paint default. */
const THEME_GROUNDS: Record<Theme, string> = { green: '#17171a', blue: '#17171a', comfy: '#17171a', light: '#f2f3f5' }

/** Writes data-theme on the target document element; green is written explicitly
 *  because themes.css keeps no [data-theme="green"] block — the base cascade is green.
 *  Also keeps the meta theme-color on the same ground so the browser chrome never
 *  shows a stale hue after a theme switch (P2-6, adversarial audit 2026-11-30). */
export function applyTheme(target: { dataset: { theme?: string } }, theme: Theme): void {
  target.dataset.theme = theme
  if (typeof document !== 'undefined') document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_GROUNDS[theme])
}

/** The localStorage mirror is a first-paint cache only; settings JSON stays authoritative. */
export function readThemeMirror(storage: { getItem(key: string): string | null } = window.localStorage): Theme {
  return normalizeTheme(storage.getItem(THEME_STORAGE_KEY))
}

export function writeThemeMirror(theme: Theme, storage: { setItem(key: string, value: string): void } = window.localStorage): void {
  storage.setItem(THEME_STORAGE_KEY, theme)
}
