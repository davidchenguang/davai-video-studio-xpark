type ShellTheme = 'green' | 'blue' | 'comfy' | 'light'

export type NativeShell = {
  backgroundColor: string
  titleBarOverlay: { color: string; symbolColor: string; height: 48 }
}

/** Per-theme native chrome. Dark themes share the Arco dark neutral ramp
 *  (bg-1 #17171A ground, bg-2 #232324 bar, muted ink #C9C9CA); hue lives only
 *  in the renderer. The light theme keeps Arco's pale chrome. */
export const NATIVE_SHELL: Record<ShellTheme, NativeShell> = {
  green: { backgroundColor: '#17171a', titleBarOverlay: { color: '#232324', symbolColor: '#c9c9ca', height: 48 } },
  blue: { backgroundColor: '#17171a', titleBarOverlay: { color: '#232324', symbolColor: '#c9c9ca', height: 48 } },
  comfy: { backgroundColor: '#17171a', titleBarOverlay: { color: '#232324', symbolColor: '#c9c9ca', height: 48 } },
  light: { backgroundColor: '#f2f3f5', titleBarOverlay: { color: '#ffffff', symbolColor: '#4e5969', height: 48 } },
}

export function shellFor(theme: unknown): NativeShell {
  const key: ShellTheme = theme === 'blue' || theme === 'comfy' || theme === 'light' ? theme : 'green'
  return NATIVE_SHELL[key]
}
