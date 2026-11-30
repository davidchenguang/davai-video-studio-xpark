type ShellTheme = 'green' | 'blue' | 'comfy' | 'light'

export type NativeShell = {
  backgroundColor: string
  titleBarOverlay: { color: string; symbolColor: string; height: 48 }
}

/** Per-theme native chrome (D17). Green deliberately replaces the legacy blue
 *  title bar — that visible change is on the D12 exception list. */
export const NATIVE_SHELL: Record<ShellTheme, NativeShell> = {
  green: { backgroundColor: '#0c100e', titleBarOverlay: { color: '#171d19', symbolColor: '#f0f5ef', height: 48 } },
  blue: { backgroundColor: '#17171a', titleBarOverlay: { color: '#232324', symbolColor: '#c9c9ca', height: 48 } },
  comfy: { backgroundColor: '#211927', titleBarOverlay: { color: '#2a2138', symbolColor: '#f5f0fa', height: 48 } },
  light: { backgroundColor: '#f2f3f5', titleBarOverlay: { color: '#ffffff', symbolColor: '#4e5969', height: 48 } },
}

export function shellFor(theme: unknown): NativeShell {
  const key: ShellTheme = theme === 'blue' || theme === 'comfy' || theme === 'light' ? theme : 'green'
  return NATIVE_SHELL[key]
}
