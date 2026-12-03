'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const source = fs.readFileSync('src/lib/theme.ts', 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const moduleExports = {}
const fakeStorage = { getItem: () => null, setItem: () => {} }
vm.runInNewContext(code, { exports: moduleExports, window: { localStorage: fakeStorage } }, { filename: 'theme.ts' })

const { THEMES, THEME_STORAGE_KEY, THEME_LABELS, isTheme, normalizeTheme, applyTheme, readThemeMirror, writeThemeMirror } = moduleExports
const host = (list) => Array.from(list)

assert.deepEqual(host(THEMES), ['green', 'blue', 'comfy', 'light'], 'four themes, fixed order')
assert.equal(THEME_STORAGE_KEY, 'minimax.theme')
assert.deepEqual(host(THEME_LABELS).map(([value]) => value), ['green', 'blue', 'comfy', 'light'])
assert.equal(THEME_LABELS.find(([value]) => value === 'blue')[1], '蓝色（Arco）')
assert.equal(THEME_LABELS.find(([value]) => value === 'light')[1], '亮色（Arco）')

assert.equal(isTheme('light'), true)
assert.equal(isTheme('dark'), false)
assert.equal(isTheme(undefined), false)

assert.equal(normalizeTheme('blue'), 'blue')
assert.equal(normalizeTheme('green'), 'green')
assert.equal(normalizeTheme(undefined), 'green')
assert.equal(normalizeTheme('BLUE'), 'green', 'theme ids are case-sensitive')
assert.equal(normalizeTheme(''), 'green')
assert.equal(normalizeTheme(null), 'green')

const target = { dataset: {} }
applyTheme(target, 'light')
assert.equal(target.dataset.theme, 'light')
applyTheme(target, 'green')
assert.equal(target.dataset.theme, 'green', 'green is written explicitly; CSS keeps no green override block')

let stored = null
const storage = { getItem: () => stored, setItem: (key, value) => { stored = value } }
writeThemeMirror('comfy', storage)
assert.equal(stored, 'comfy')
assert.equal(readThemeMirror(storage), 'comfy')
storage.getItem = () => 'bogus'
assert.equal(readThemeMirror(storage), 'green', 'mirror with invalid value falls back to green')
storage.getItem = () => null
assert.equal(readThemeMirror(storage), 'green', 'absent mirror reads as green')

console.log('PASS: theme domain (themes, labels, normalize, apply, mirror)')

// ---- Renderer application points (structural assertions) ----
const readSource = (path) => fs.readFileSync(path, 'utf8')

// ---- Rule-subject helpers + the registered control families (2026-11-30 round-2 audit) ----
// The old detector matched "button" anywhere in a selector, so a rule only
// counted as a control when the keyword happened to end a class name — every
// `.foo button` rule slipped through. These look at the rule's subject.
const controlSubject = (sel) => {
  const s = sel.replace(/::?[a-z-]+(\([^)]*\))?/g, ' ').replace(/\[[^\]]*\]/g, ' ')
  const parts = s.split(/[\s>+~]+/).filter(Boolean)
  if (!parts.length) return null
  const bits = parts[parts.length - 1].split('.')
  const tag = bits[0].toLowerCase()
  if (['button', 'input', 'select', 'textarea'].includes(tag)) return tag
  const last = (bits[bits.length - 1] || '').toLowerCase()
  if (bits.length >= 2 && /(?:^|[-_])(button|input|select|textarea)$/.test(last)) return last
  return null
}
// The chip family (Arco Tag = radius-small): the subject must BE a chip
// element (span/kbd/code/b/i/em/mark) or a class named like one. A class that
// merely contains the word — `.h3-tag-context-menu`, `.reference-role-badges`
// — is not a chip unless its subject says so.
const chipSubject = (sel) => {
  const s = sel.replace(/::?[a-z-]+(\([^)]*\))?/g, ' ').replace(/\[[^\]]*\]/g, ' ')
  const parts = s.split(/[\s>+~]+/).filter(Boolean)
  if (!parts.length) return null
  const bits = parts[parts.length - 1].split('.')
  const tag = bits[0].toLowerCase()
  if (['span', 'kbd', 'code', 'b', 'i', 'em', 'mark'].includes(tag)) return tag
  const last = (bits[bits.length - 1] || '').toLowerCase()
  if (bits.length >= 2 && /(?:^|[-_])(chip|badge|tag|kbd)$/.test(last)) return last
  return null
}
// Native form widgets keep the browser's geometry (Arco checkbox is 14×14).
const nativeWidget = (sel) => /\[type\s*=\s*['"]?(checkbox|radio|range)/i.test(sel)
// The tile family: content-driven cards and rows (height comes from content,
// radius is the 4px tile scale). Every entry carries its reason.
const TILE_WHITELIST = [
  '.continue-mode button', '.continue-method button', // choice cards (icon + label + note)
  '.scratchpad-tool-grid button', '.scratchpad-destinations button', // tool/target tiles
  '.character-project-list > div > button', '.character-project-list img', // project rows + thumbs
  '.create-presets button', // preset option tiles
  '.movie-media-list > button', // media rows (thumb + meta, drag handles)
  '.movie-clip-timeline button', // clip cards on the timeline
  '.bible-library-strip button', // strip tabs with thumbnails
  '.character-reference-mosaic button', // 85px drop tiles
  '.character-primary-preview > button', // empty-state drop target (fills the media tile)
  '.creative-tools-bar button', // column icon+label tool tiles
  '.music3-preset-grid button', // preset cards (icon + title + note)
  '.video-prompt-command-results > button', '.video-preview-history > button', // history rows
  '.video-result-history > button', // result rows (thumb + meta)
]
// The row tier (40px): Arco's vertical menu item (padding 0 12px / line-height
// 40px) — the sidebar rows, the tab rows and the option rows inside menus.
const ROW_WHITELIST = [
  '.nav-button', // sidebar menu row
  '.ui-tabs-list', '.ui-tabs-trigger', // tab row
  '.workspace-section-tabs button', // workspace section tabs
  '.create-options-menu-panel .mode-tabs button', '.scene-tools-menu-panel button', // option rows in menus
  '.movie-steps button', // stepper rows
]
// The micro family (below 24px): timeline markers, sliders, hidden inputs.
const MICRO_WHITELIST = [
  '.bookmark-timeline > button', '.clip-actions button', // timeline markers
  '.video-step-control input', // range slider
  '.shot-reference-actions span button', // inline shot action
  '.mobile-reference-add input', '.mobile-file-picker input', // hidden file inputs
]

{
  const main = readSource('src/main.tsx')
  const themesImport = main.indexOf("import './styles/themes.css'")
  const refreshImport = main.indexOf("import './styles/studio-refresh.css'")
  assert.ok(themesImport > -1, 'main.tsx imports themes.css')
  assert.ok(refreshImport > -1 && themesImport > refreshImport, 'themes.css imports after studio-refresh.css')
  assert.ok(/applyTheme\(document\.documentElement,\s*readThemeMirror\(\)\)/.test(main), 'main.tsx applies the theme mirror before render')

  const app = readSource('src/App.tsx')
  assert.ok(/getSettings\(\)\.then/.test(app), 'sanity: App loads settings')
  const thenBody = app.slice(app.indexOf('getSettings().then'))
  assert.ok(thenBody.includes('writeThemeMirror'), 'settings load overwrites the mirror (settings JSON is authoritative)')

  const settingsView = readSource('src/components/SettingsView.tsx')
  assert.ok(settingsView.includes('label="界面主题"'), 'settings has the theme dropdown')
  assert.ok(settingsView.includes('THEME_LABELS'), 'theme options come from THEME_LABELS')
}

// ---- Cross-window sync (structural assertions) ----
{
  const editor = readSource('src/MovieEditorWindow.tsx')
  assert.ok(editor.includes('THEME_STORAGE_KEY'), 'movie editor listens for the theme mirror')
  assert.ok(/addEventListener\('storage'/.test(editor), 'movie editor has a storage listener')
  assert.ok(editor.includes('applyTheme'), 'movie editor applies the theme')

  const app = readSource('src/App.tsx')
  const detach = app.slice(app.indexOf("window.open('', 'davai-video-preview'"))
  assert.ok(detach.includes('dataset.theme'), 'video preview popout copies data-theme at detach')
  // While the popout is open it has to keep following the main document.
  const sync = app.slice(app.indexOf('const popup = popoutRef.current'))
  assert.ok(sync.slice(0, 400).includes('dataset.theme'), 'an open preview popout keeps data-theme in step with the main document')
}

// ---- Native shell theme table (structural + behavioral) ----
{
  const code = fs.readFileSync('electron/nativeShellTheme.ts', 'utf8')
  const compiled = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const shellExports = {}
  vm.runInNewContext(compiled, { exports: shellExports }, { filename: 'nativeShellTheme.ts' })
  const { NATIVE_SHELL, shellFor } = shellExports

  assert.deepEqual(Object.keys(NATIVE_SHELL).sort(), ['blue', 'comfy', 'green', 'light'], 'shell table covers four themes')
  assert.equal(shellFor('light'), NATIVE_SHELL.light)
  assert.equal(shellFor('bogus'), NATIVE_SHELL.green, 'invalid theme falls back to the green shell')
  assert.equal(shellFor('light', true), NATIVE_SHELL.light, 'every window follows the theme — the media shell carve-out is gone')
  assert.equal(NATIVE_SHELL.green.backgroundColor, '#17171a', 'dark shells share the Arco dark ground (bg-1)')
  assert.equal(NATIVE_SHELL.comfy.backgroundColor, '#17171a', 'the comfy shell rides the same Arco dark ground')
  assert.equal(NATIVE_SHELL.blue.titleBarOverlay.color, '#232324', 'blue shell follows the Arco dark surface (bg-2)')
  assert.equal(NATIVE_SHELL.green.titleBarOverlay.color, '#232324', 'green shell follows the Arco dark surface (bg-2)')
  assert.equal(NATIVE_SHELL.comfy.titleBarOverlay.color, '#232324', 'comfy shell follows the Arco dark surface (bg-2)')

  const main = readSource('electron/main.ts')
  assert.ok(!main.includes("nativeTheme.themeSource = 'dark'"), 'hard-coded dark themeSource is gone')
  assert.ok(main.includes("'theme:set-native-shell'"), 'main registers the native-shell IPC channel')
  const preload = readSource('electron/preload.ts')
  assert.ok(preload.includes('setNativeTheme'), 'preload exposes setNativeTheme')
}

// ---- LAN appearance endpoint and companion pages ----
{
  const main = readSource('electron/main.ts')
  assert.ok(main.includes("'/api/lan/appearance'"), 'LAN serves the appearance endpoint')

  const mobile = readSource('src/MobileApp.tsx')
  assert.ok(mobile.includes("'/api/lan/appearance'"), 'MobileApp has a browser-preview mock for appearance')
  assert.ok(mobile.includes('applyTheme'), 'MobileApp applies the theme through applyTheme')
  const themeLib = readSource('src/lib/theme.ts')
  assert.ok(/meta\[name="theme-color"\]/.test(themeLib), 'applyTheme keeps the browser chrome (meta theme-color) on the theme ground')
  assert.ok(/light:\s*'#f2f3f5'/.test(themeLib) && /comfy:\s*'#17171a'/.test(themeLib), 'the theme-color grounds match the Arco dark bg-1 / gray-2 desk')

  const app = readSource('src/App.tsx')
  assert.ok(/\/api\/lan\/appearance/.test(app), 'App fetches appearance in LAN browser context')
}

// ---- themes.css variable vocabulary skeleton ----
{
  const themes = readSource('src/styles/themes.css')
  assert.ok(/:root\s*\{/.test(themes), 'themes.css defines the :root base block')
  const themeBlocks = ['blue', 'comfy', 'light'].map((name) => `[data-theme="${name}"]`)
  for (const block of themeBlocks) assert.ok(themes.includes(block), `themes.css has a ${block} override block`)
  assert.ok((themes.match(/color-scheme/g) ?? []).length >= 3, 'each theme declares color-scheme')
  assert.ok(!themes.includes('[data-theme="green"]'), 'green keeps no override block (the base cascade is green)')
  for (const variable of ['--action-to', '--action-soft', '--accent-hover', '--info-accent', '--info-accent-soft', '--check-tint', '--preview-bg', '--preview-panel', '--preview-line', '--identity-movie', '--playhead']) {
    assert.ok(themes.includes(`${variable}:`), `:root defines ${variable}`)
  }
  // Arco button idiom (2026-11-30): primary CTAs are FLAT — the action-gradient
  // pair is retired; --action-from must not come back anywhere.
  assert.ok(!themes.includes('--action-from:'), 'the action-gradient pair is retired')
  for (const id of ['blue', 'comfy', 'light']) {
    const re = new RegExp(`html\\[data-theme="${id}"\\][^{]*\\{[^}]*--accent-hover:`)
    assert.ok(re.test(themes), `${id} defines --accent-hover (the Arco button hover stop)`)
  }

  const readme = readSource('src/styles/README.md')
  assert.ok(readme.includes('themes.css'), 'styles README documents themes.css')
}

// ---- Media furniture follows the theme (2026-11-30: no D7 exemption) ----
// The dark-studio carve-out is gone: every media surface — preview panels,
// monitor chrome, scratch glass — resolves to the theme vocabulary, so no
// theme may pin a private media palette of its own.
{
  const themes = readSource('src/styles/themes.css')
  const lightStart = themes.indexOf('html[data-theme="light"]')
  assert.ok(lightStart > -1, 'light block exists')
  const lightGroup = themes.indexOf('{', lightStart)
  const lightBody = themes.slice(lightGroup, themes.indexOf('}', lightGroup) + 1)
  assert.ok(/color-scheme:\s*light/.test(themes.slice(lightStart)), 'light block declares color-scheme: light')
  const accentInk = themes.slice(lightStart).match(/--accent-ink:\s*([^;]+);/)?.[1]?.trim()
  assert.ok(accentInk, 'light block defines --accent-ink (deep green actions need light ink)')
  for (const token of ['--preview-panel', '--preview-line', '--preview-ink', '--preview-accent', '--monitor-chrome']) {
    assert.ok(!new RegExp(`${token}:`).test(lightBody), `the light theme does not pin a private ${token}`)
  }
}

// ---- Light theme: an aluminum desk with white paper on it ----
// The light theme is the daylight half of a color-judging studio. The
// requirement holder re-pinned it on 2026-11-13: the ground became an
// aluminum desk a clear step below the panels, so a white panel reads as
// paper on a desk instead of dissolving into a white-on-white page (the
// light theme exists for strong ambient light, where a 2% step disappears);
// the gray ladder carries no green temperature at all; the brand green stops
// being the structure and becomes a seal — the only green on the page; and
// the primary action is ink, not brand.
{
  const themes = readSource('src/styles/themes.css')
  const lightStart = themes.indexOf('html[data-theme="light"]')
  const lightBody = themes.slice(lightStart)
  const hexOf = (body, token) => body.match(new RegExp(`${token}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]
  const channelsOf = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '')
    return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : null
  }
  const luminanceOf = (hex) => {
    const [r, g, b] = channelsOf(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const alphaOf = (value) => { const m = /\/\s*([\d.]+)%\s*\)/.exec(value); return m ? Number(m[1]) / 100 : null }

  // The desk is Arco gray-2, the paper white: the step is Arco's own tinted-page
  // scale (their gray-1 pages float cards even more subtly).
  const bg = hexOf(lightBody, '--bg')
  const surface = hexOf(lightBody, '--surface')
  assert.ok(bg && /^#f2f3f5$/i.test(bg), `the light ground is the Arco gray-2 desk #f2f3f5, got ${bg}`)
  assert.ok(surface && /^#ffffff$/i.test(surface), `the light panels stay white paper, got ${surface}`)
  const paperL = luminanceOf(surface)
  const deskL = luminanceOf(bg)
  assert.ok(paperL - deskL >= 0.09, `the desk stays a step below the paper at Arco's page scale (${(paperL - deskL).toFixed(3)})`)
  // The ladder keeps its order: a raised surface, the desk, then the recessed steps.
  const ladder = ['--surface-1', '--bg', '--surface-2', '--surface-3'].map((t) => luminanceOf(hexOf(lightBody, t)))
  assert.ok(ladder[0] > ladder[1] && ladder[1] > ladder[2] && ladder[2] > ladder[3],
    `the light ladder keeps its order (${ladder.map((v) => v.toFixed(3)).join(' > ')})`)

  // No green temperature anywhere: the green channel never leads on the
  // surfaces, and never leads at all on the inks (the old ladder carried the
  // brand temperature into every step, down to the text color).
  for (const token of ['--bg', '--surface-1', '--surface-2', '--surface-3', '--line', '--line-strong']) {
    const value = hexOf(lightBody, token)
    const c = channelsOf(value)
    assert.ok(c, `light: ${token} is a hex (${value})`)
    // Arco's gray ladder carries a faint cool cast by design (gray-4 spans 11
    // RGB points); "neutral" here means no visible hue, not channel equality.
    assert.ok(Math.max(...c) - Math.min(...c) <= 12, `light: ${token} (${value}) stays a neutral gray — Arco's own cast allowed`)
    assert.ok(c[1] <= Math.max(c[0], c[2]) + 1, `light: ${token} (${value}) carries no green cast — the G channel does not lead`)
  }
  for (const token of ['--text', '--muted', '--muted-2']) {
    const value = hexOf(lightBody, token)
    const c = channelsOf(value)
    assert.ok(c && c[1] <= Math.max(c[0], c[2]), `light: ${token} (${value}) is an ink with no green cast`)
  }

  // The accent is Arco arcoblue-6; primary CTAs are flat accent with the
  // Arco hover stop (light 5 号). Arco's own pairing: one primary, ink carries the structure.
  const accent = hexOf(lightBody, '--accent')
  assert.ok(accent && /^#165dff$/i.test(accent), `the light accent is Arco arcoblue-6 (${accent})`)
  const accentHover = hexOf(lightBody, '--accent-hover')
  const actionTo = hexOf(lightBody, '--action-to')
  assert.ok(accentHover && /^#4080ff$/i.test(accentHover), `the primary hover is arcoblue-5 (${accentHover})`)
  assert.ok(actionTo && /^#0e42d2$/i.test(actionTo), `the action text ink stays on arcoblue-7 (${actionTo})`)
  // The desk is lit by a neutral Arco-gray sheen, not washed with color.
  const pageGlow = lightBody.match(/--page-glow:\s*([^;]+);/)?.[1]
  assert.ok(pageGlow && /rgb\(\s*29 33 41/.test(pageGlow), `the light page glow is a neutral Arco-gray sheen (${pageGlow})`)

  // The media canvas is the theme's raised surface (no private charcoal).
  assert.ok(!/--preview-panel:/.test(lightBody), 'the light theme inherits the shared media canvas')

  // Daylight chrome weights are unchanged.
  const scrimLight = lightBody.match(/--scrim:\s*([^;]+);/)?.[1]
  assert.ok(scrimLight && (alphaOf(scrimLight) ?? 1) < 0.5, `light: the dialog scrim is daylight-weight (${scrimLight})`)
  const popoverLight = lightBody.match(/--oy-shadow-popover:\s*([^;]+);/)?.[1]
  assert.ok(popoverLight && (alphaOf(popoverLight) ?? 1) < 0.3, `light: the popover shadow is daylight-weight (${popoverLight})`)
  const dialogShadowLight = lightBody.match(/--dialog-shadow:\s*([^;]+);/)?.[1]
  assert.ok(dialogShadowLight && (alphaOf(dialogShadowLight) ?? 1) < 0.4, `light: the dialog shadow is daylight-weight (${dialogShadowLight})`)
  const rootBody = themes.slice(themes.indexOf(':root'), themes.indexOf('}', themes.indexOf(':root')))
  assert.ok(/--scrim:\s*rgb\(0 0 0 \/ 78%\)/.test(rootBody), ':root pins the night scrim the dark themes render today')
  assert.ok(/--dialog-shadow:\s*0 28px 90px rgb\(0 0 0 \/ 70%\)/.test(rootBody), ':root pins the night dialog shadow the dark themes render today')
  const ui = readSource('src/components/ui/ui.css')
  assert.ok(/\.ui-dialog-overlay\{[^}]*background:\s*var\(--scrim/.test(ui), 'the dialog overlay uses the scrim vocabulary')
  assert.ok(/\.ui-dialog-content\{[^}]*box-shadow:\s*var\(--dialog-shadow/.test(ui), 'the dialog shadow uses the dialog-shadow vocabulary')
  assert.ok(/html\[data-theme="light"\][^{]*::selection\s*\{/.test(themes), 'the light theme styles the selection highlight')
  assert.ok(/html\[data-theme="light"\] ::selection\s*\{[^}]*background:\s*rgb\(22 93 255/.test(themes), 'the light selection follows arcoblue')
  // The native shell and the mobile chrome follow the desk.
  const shell = readSource('electron/nativeShellTheme.ts')
  assert.ok(/light:\s*\{\s*backgroundColor:\s*'#f2f3f5'/.test(shell), 'the native shell ground matches the Arco gray-2 desk')
  assert.ok(/light:\s*\{[^}]*symbolColor:\s*'#4e5969'/.test(shell), 'the native shell glyphs follow the Arco text-2 ink')
  assert.ok(readSource('src/lib/theme.ts').includes("light: '#f2f3f5'"), 'the mobile browser chrome matches the Arco gray-2 desk')
}

// ---- The media family: one theme vocabulary for every media surface ----
// The D7 dark-studio carve-out is retired (2026-11-30): the canvas, the
// monitor chrome, the scratch glass and the alpha checker all resolve to the
// theme vocabulary, so a media surface reads as a panel of the current theme
// instead of a private charcoal room.
{
  const themes = readSource('src/styles/themes.css')
  const rootBody = themes.slice(themes.indexOf(':root'), themes.indexOf('}', themes.indexOf(':root')))
  const lightStart = themes.indexOf('html[data-theme="light"]')
  const lightBody = themes.slice(lightStart)
  const blueBody = themes.slice(themes.indexOf('html[data-theme="blue"]'), lightStart)
  const comfyBody = themes.slice(themes.indexOf('html[data-theme="comfy"]'), lightStart)

  // 1. The media family is written once, in theme vocabulary.
  for (const [token, alias] of [
    ['--preview-panel', 'var(--surface-2)'],
    ['--preview-line', 'var(--line)'],
    ['--preview-ink', 'var(--text)'],
    ['--preview-accent', 'var(--accent)'],
    ['--monitor-chrome', 'var(--surface-2)'],
  ]) {
    assert.ok(new RegExp(`${token}:\\s*${alias.replace(/[()]/g, '\\$&')};`).test(rootBody), `:root defines ${token} as ${alias}`)
  }
  // 2. No theme may pin a private media palette of its own.
  for (const [name, body] of [['blue', blueBody], ['comfy', comfyBody], ['light', lightBody]]) {
    for (const token of ['--preview-panel', '--preview-line', '--preview-ink', '--preview-accent', '--monitor-chrome']) {
      assert.ok(!new RegExp(`${token}:`).test(body), `the ${name} theme inherits the shared ${token}`)
    }
  }
  // 3. The media furniture still needs its own ink, hairline and alpha
  //    checker — all resolved from the theme vocabulary.
  for (const token of ['--preview-hairline', '--preview-caption-ink', '--preview-strong-ink', '--preview-checker', '--preview-empty-ground']) {
    assert.ok(new RegExp(`${token}:`).test(rootBody), `:root defines ${token}`)
  }
  assert.ok(/--preview-checker:\s*var\(--surface-2\)/.test(lightBody), 'the light theme checks alpha against a raised gray, not against white')
  // An empty media area shows the ground behind it in every theme.
  assert.ok(
    /--preview-empty-ground:\s*transparent/.test(rootBody),
    ':root leaves the empty media ground to the ground behind it',
  )
  assert.ok(
    !/--preview-empty-ground/.test(lightBody),
    'the light theme does not paint the empty media area with a private canvas',
  )

  // 5. Every media surface paints the one canvas.
  const audit = readSource('src/workspace-audit.css')
  assert.ok(/\.character-primary-preview\s*\{[^}]*background:\s*var\(--preview-panel\)/.test(audit), 'the character identity preview paints the canvas vocabulary')
  const features = readSource('src/styles/feature-workspaces.css')
  assert.ok(/\.reference-prep-source\s*\{[^}]*background:\s*var\(--preview-panel\)/.test(features), 'the reference-prep source paints the canvas vocabulary')
  assert.ok(/\.reference-prep-results figure\s*\{[^}]*background:\s*var\(--preview-panel\)/.test(features), 'the reference-prep result paints the canvas vocabulary')
  assert.ok(/\.reference-prep-results img\s*\{[^}]*var\(--preview-checker\)/.test(features), 'the alpha checkerboard uses the checker vocabulary')
  assert.ok(/\.reference-prep-source figcaption\s*\{[^}]*color:\s*var\(--preview-caption-ink\)/.test(features), 'the caption on a canvas uses the caption-ink vocabulary')
  assert.ok(/\.reference-prep-empty\s*\{[^}]*background:\s*var\(--preview-empty-ground\)/.test(features), 'the empty media area keeps the canvas rule in every theme')
  assert.ok(/\.reference-prep-empty\s*\{[^}]*color:\s*var\(--preview-caption-ink\)/.test(features), 'the empty media area uses the caption-ink vocabulary')
  assert.ok(/\.reference-prep-empty strong\s*\{[^}]*color:\s*var\(--preview-strong-ink\)/.test(features), 'the empty media area heading uses the strong-ink vocabulary')

  // 6. The dark-room tools keep their identity palette, written down once.
  for (const token of ['--tool-card-from', '--tool-card-to', '--tool-card-line', '--tool-stage', '--tool-inset', '--tool-shadow', '--ripple-card-from', '--ripple-card-to', '--ripple-card-line', '--ripple-shadow']) {
    assert.ok(new RegExp(`${token}:`).test(rootBody), `:root defines ${token}`)
    assert.ok(!new RegExp(`${token}:`).test(lightBody), `${token} is theme-independent — the tools keep their own identity`)
  }
  const photoEdit = readSource('src/components/photo-edit.css')
  const ripple = readSource('src/components/ltx-ripple.css')
  const hardcoded = ['#11131c', '#10121b', '#0d0f17', '#171923', '#181923', '#252637', '#1b1d2a', '#272733', '#37394a', '#3b3d4d']
  for (const hex of hardcoded) {
    assert.ok(!photoEdit.includes(hex), `photo-edit.css has no hardcoded dark (${hex}) — the tool vocabulary owns it`)
    assert.ok(!ripple.includes(hex), `ltx-ripple.css has no hardcoded dark (${hex}) — the tool vocabulary owns it`)
  }
  assert.ok(/\.photo-edit-card\s*\{[^}]*var\(--tool-card-from\)[^}]*var\(--tool-card-to\)/.test(photoEdit), 'the photo-edit card paints the tool card vocabulary')
  assert.ok(/\.photo-edit-image-picker[^}]*\{[^}]*background:\s*var\(--tool-stage\)/.test(photoEdit), 'the photo-edit stage paints the tool stage vocabulary')
  assert.ok(/\.ripple-card\s*\{[^}]*var\(--ripple-card-from\)[^}]*var\(--ripple-card-to\)/.test(ripple), 'the ripple card keeps its own identity in the tool vocabulary')
  assert.ok(/\.ripple-result-stage\s*\{[^}]*background:\s*var\(--tool-stage\)/.test(ripple), 'the ripple stage paints the tool stage vocabulary')
}

// ---- No self-referencing custom properties (Chromium poisons them) ----
// `--x: var(--x)` — with or without a fallback — is a cycle: the declaration
// computes to the guaranteed-invalid value and every usage silently falls
// back to `unset`. It is invisible in review and shows up as a wrong color.
{
  const cssFiles = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`
      if (entry.isDirectory()) walk(path)
      else if (entry.name.endsWith('.css')) cssFiles.push(path)
    }
  }
  walk('src')
  const selfReference = /(--[a-z0-9-]+)\s*:\s*var\(\s*\1\s*(?:,|\))/gi
  const offenders = []
  for (const file of cssFiles) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      let match
      selfReference.lastIndex = 0
      while ((match = selfReference.exec(line))) offenders.push(`${file}:${index + 1} ${match[1]}`)
    })
  }
  assert.deepEqual(offenders, [], `no custom property may reference itself: ${offenders.join(', ')}`)
}

// ---- Strict Arco type + radius ladders (2026-11-27) ----
// 字号阶梯 {12,14,16,20,24,28}、圆角四档 {2,4,8,999(+50%)}、全局行高 1.5715。
{
  const tokens = readSource('src/styles/tokens.css')
  assert.ok(/--oy-font-micro:\s*12px/.test(tokens), 'font floor is 12px (Arco minimum)')
  assert.ok(/--oy-font-body:\s*14px/.test(tokens), 'body type is 14px (Arco default)')
  assert.ok(/--oy-radius:\s*2px/.test(tokens), 'controls ride the 2px radius token')
  const shell = readSource('src/production-workspace.css')
  assert.ok(/line-height:1\.5715/.test(shell), 'global line-height 1.5715 on the shell root')
  const files = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                 ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                 ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                 'src/components/ui/ui.css']
  for (const file of files) {
    const css = readSource(file)
    // covers `font-size:11px` and the `font:` shorthand (first px number is the size)
    const badFont = [...css.matchAll(/font-size:\s*(?:[0-9]|1[013579]|2[1357]|3\d)px/g),
                     ...css.matchAll(/font:\s*(?!\s*(?:inherit|normal)[^a-z])[^;{}]*?(?:\s|:)([0-9]|1[013579]|2[1357]|3\d)px/g).filter(m => m[0].includes('px'))]
    assert.deepEqual(badFont.map(m => m[0]), [], `${file} keeps type on the Arco ladder 12/14/16/20/24/28: ${badFont.map(m => m[0]).join(', ')}`)
    // The `font:` shorthand carries a weight too — Arco's compiled bundle
    // only uses 400/500/600, so a shorthand may not smuggle in 700.
    const badShorthand = [...css.matchAll(/(?<![\w-])font\s*:\s*([^;{}]+)/g)]
      .map(m => m[1].trim())
      .filter(v => !/^(?:inherit|normal|initial|unset)$/i.test(v))
      .filter(v => {
        const w = v.match(/(?:^|\s)(\d{3})(?:\s|$)/)
        if (w) return !['400', '500', '600'].includes(w[1])
        return /\b(?:bold|bolder)\b/i.test(v)
      })
    assert.deepEqual(badShorthand, [], `${file} keeps the shorthand weight on 400/500/600 (Arco has no 700): ${badShorthand.join(', ')}`)
    // Arco's compiled components use only none(0)/small(2)/medium(4) (+circle
    // / pill 999): the large 8px stop exists in the scale but zero components
    // use it, and .arco-card itself is border-radius-none. Every px token
    // inside every declaration (multi-value shorthands included) must sit on
    // {0,2,4,999}.
    const badRadius = [...css.matchAll(/border-radius:\s*([^;{}]+)/g)]
      .flatMap(m => (m[1].match(/[0-9.]+px/g) || []).filter(v => !['0px', '2px', '4px', '999px'].includes(v)))
    assert.deepEqual(badRadius, [], `${file} keeps radii on the Arco stops 0/2/4/999: ${badRadius.join(', ')}`)
    // Controls (button/input/select/textarea, Arco btn/input/select/menu-item/
    // tag are all radius-small) must sit at 2px — 4px is reserved for tiles and
    // option cards. The tile whitelist is the sanctioned multi-line/media
    // container family; anything new that wants 4px has to be a tile, not a
    // control, and joins the list here with a reason.
    // Two-way radius law. Arco's Button/Input/Select/MenuItem/Tag are all
    // radius-small (2px); 4px is the tile scale and 0px is never a control.
    // The old rule only policed 4px, so every 0px control passed — the
    // structural blind spot the round-2 audit found.
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1], body = m[2]
      const radii = [...body.matchAll(/border-radius:\s*([^;{}]+)/g)].map(x => x[1].trim())
      if (!radii.length) continue
      const subject = controlSubject(sel)
      if (!subject || nativeWidget(sel)) continue
      const tile = TILE_WHITELIST.some(sig => sel.includes(sig))
      for (const r of radii) {
        const values = (r.match(/[0-9.]+(?:px|%)?/g) || []).map(v => (v === '0' ? '0px' : v))
        if (!values.length) continue
        // A mixed shorthand encodes an attached-edge shape (a tab sitting on
        // a panel border): it may square one side but still rides the scale.
        if (values.length > 1) {
          if (values.some(v => !['0px', '2px', '4px'].includes(v))) {
            assert.fail(`${file}: the control radius shorthand must ride the 0/2/4 scale: ${sel.trim().slice(0, 90)} -> ${r}`)
          }
          continue
        }
        const allowed = tile ? ['2px', '4px'] : ['2px']
        if (!allowed.includes(values[0])) {
          assert.fail(`${file}: control rule must use radius 2px (Arco radius-small); 4px belongs to the tile scale and 0px is never a control: ${sel.trim().slice(0, 90)} -> ${r}`)
        }
      }
    }
    // chips/badges/kbd ride the Arco Tag idiom (radius-small); only image
    // thumbnails keep the 4px tile scale. The old detector matched the WORDS
    // "span|kbd|chip|tag|badge" anywhere in the selector, so `.h3-tag-context-menu`
    // (a context menu — a floating layer, 4px) was misfiled as a badge. The
    // subject decides the role, same as controlSubject does for controls.
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1], body = m[2]
      if (!/border-radius:\s*4px/.test(body)) continue
      if (TILE_WHITELIST.some(sig => sel.includes(sig))) continue
      if (/\bimg\b/.test(sel)) continue
      if (chipSubject(sel)) {
        assert.fail(`${file}: chip/badge/kbd family rides the Arco tag radius 2px: ${sel.trim().slice(0, 90)}`)
      }
    }
  }
}

// ---- Control-text tier (2026-12-02 input/select font census) ----
// Arco 的控件文字只有一档：14px / 400 / 1.5715（mini 24px 高例外 12px；
// compiled bundle 里 font-size:16px 出现 0 次——控件没有 16px 档）。
// 基线层 shell-and-controls.css 钉档；组件层不得再写 font:inherit /
// font-size:12px / 16px / 500+ 字重——特异性更高，会让控件文字随 label 漂移。
{
  const base = readSource('src/styles/shell-and-controls.css')
  assert.ok(/input,\s*textarea,\s*select\s*\{\s*font:\s*400\s*14px\/1\.5715\s*var\(--oy-font-family\)\s*;?\s*\}/.test(base),
    'the base layer pins control text at 400 14px/1.5715 (Arco .arco-input tier)')
  assert.ok(/^button\s*\{\s*font:\s*inherit;?\s*\}/m.test(base),
    'buttons keep font:inherit in the base layer (control tier does not apply to button labels)')

  // 注册例外：24px mini 档控件保留 12px（Arco btn/input-size-mini = 24/12）。
  const CONTROL_TEXT_MINI = [
    '.status-bar-attention select', // 状态栏 24px 档
    '.bookmark-list article label input', // 书签时间码 24px 档（等宽）
  ]
  // 注册例外：Arco Typography editable 标题档（h4 可编辑标题 = 20px/600）。
  const CONTROL_TEXT_TITLE = ['.continue-editor-heading input']

  const files = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                 ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                 ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                 'src/components/ui/ui.css']
  for (const file of files) {
    const css = readSource(file)
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1], body = m[2]
      const subject = controlSubject(sel)
      if (!subject || /button$/.test(subject) || nativeWidget(sel)) continue
      if (/font\s*:\s*inherit/.test(body) || /font-size\s*:\s*inherit/.test(body)) {
        assert.fail(`${file}: control rule must not say font:inherit — it out-ranks the base tier and re-leaks label type: ${sel.trim().slice(0, 90)}`)
      }
      const isMini = CONTROL_TEXT_MINI.some(sig => sel.includes(sig))
      const isTitle = CONTROL_TEXT_TITLE.some(sig => sel.includes(sig))
      const fontSizes = [...body.matchAll(/font-size\s*:\s*(\d+)px/g).map(x => x[1]),
                        ...[...body.matchAll(/(?<![\w-])font\s*:\s*([^;{}]+)/g)].flatMap(x => { const g = x[1].match(/(?:^|\s)(\d{2})px(?:\/|\s|$)/); return g ? [g[1]] : [] })]
      for (const size of fontSizes) {
        if (size === '14') continue
        if (size === '12' && isMini) continue
        if (size === '20' && isTitle) continue
        assert.fail(`${file}: control text sits at 14px (Arco .arco-input); 12px belongs to the 24px mini tier, 16px does not exist on controls: ${sel.trim().slice(0, 90)} -> ${size}px`)
      }
      const weight = body.match(/font-weight\s*:\s*(\d{3})/)?.[1]
                 || [...body.matchAll(/(?<![\w-])font\s*:\s*([^;{}]+)/g)].map(x => x[1].match(/(?:^|\s)(\d{3})(?:\s|\/)/)?.[1]).find(Boolean)
      if (weight && weight !== '400' && !isTitle) {
        assert.fail(`${file}: control text weight is 400 (Arco controls have no 500/600 tier; the editable title is the one exception): ${sel.trim().slice(0, 90)} -> ${weight}`)
      }
    }
  }

  // 例外钉死：例外条目本身不得被删（否则 mini 24px 控件会被基线顶回 14px/32px）。
  const continueCss = readSource('src/components/continue-workspace.css')
  assert.ok(/\.continue-editor-heading input\s*\{[^}]*font:\s*600\s*20px\/1\.4\s*var\(--oy-font-family\)/.test(continueCss),
    'the editable heading keeps the registered Arco Typography title tier 600 20px/1.4')
  const creationCss = readSource('src/styles/creation-workspaces.css')
  assert.ok(/\.bookmark-list article label input\s*\{[^}]*font-size:\s*12px/.test(creationCss),
    'the bookmark timecode keeps its registered mini tier 12px')
  const workstationCss = readSource('src/styles/workstation.css')
  assert.ok(/\.status-bar-attention select\s*\{[^}]*font-size:\s*12px/.test(workstationCss),
    'the status-bar select keeps its registered mini tier 12px')
}

// ---- Selection-state winner layers (2026-12-03 Phase 4 two-theme sweep) ----
// 蓝/亮双主题逐屏普查抓到两处「登记 ≠ 运行时」级联矛盾：获胜层携带旧中性值，
// 把登记的选中形（软主色底 + accent 边 / asset-tone 软底）压成灰底。
{
  // ① 选项卡选中形：每个定义层都必须携带 accent 边 + accent-soft 底（§5.2
  // 分段控件选中）。规则级形状钉——获胜层回退到手写彩边/灰底即咬。
  for (const [file, sel] of [['src/styles/workstation.css', '.zimage-mode-picker label.selected, .model-choice-grid label.selected'],
                             ['src/styles/creation-workspaces.css', '.model-choice-grid label.selected']]) {
    const css = readSource(file)
    const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find(m => m[1].trim() === sel)
    assert.ok(rule, `${file} still defines ${sel} (the single-shape rule must not vanish)`)
    assert.ok(/border-color:\s*var\(--accent\)/.test(rule[2]) && /background:\s*var\(--accent-soft\)/.test(rule[2]),
      `${file}: ${sel} must carry the registered shape accent border + accent-soft background`)
    assert.ok(!/surface-3/.test(rule[2]), `${file}: ${sel} must not fall back to a neutral grey fill`)
  }
  // ② 素材列表选中行：tone 软底族（movie-and-mobile 的 45% tone 边 + workstation
  // 的 13% tone 混底）是登记形；workspace-theme 的灰色中和层已删除，不得复生。
  const themeCss = readSource('src/workspace-theme.css')
  assert.ok(!/\.character-project-list\s*>\s*div\s*>\s*button\.active/.test(themeCss),
    'workspace-theme.css must not re-add a .character-project-list active neutralizer — the tone-tinted layers own this state')
  for (const file of [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                       ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`)]) {
    for (const m of readSource(file).matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/character-project-list/.test(m[1]) || !/\.active/.test(m[1])) continue
      assert.ok(!/var\(--surface-3\)/.test(m[2]),
        `${file}: the project-list active row must not be neutralized to surface-3 (tone-tinted soft is the registered shape): ${m[1].trim().slice(0, 90)}`)
    }
  }
}

// ---- Guard blind spots closed (2026-11-30 adversarial audit) ----
// An external read-only audit against the official Arco bundle found five
// violation classes this guard could not see. All five are assertions now:
// ① CSS validity (a duplicated property name silently drops the declaration);
// ② dynamic type (clamp()/calc() sizes never matched the ladder regex);
// ③ ms / integer-second durations; ④ color literals outside CSS files;
// ⑤ bare z-index above the local-stacking range.
{
  const palette = new Set(JSON.parse(fs.readFileSync('scripts/arco-palette.json', 'utf8')))
  const cssFiles = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                    ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                    ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                    'src/components/ui/ui.css']
  // ① CSS validity: balanced blocks + no duplicated property inside a declaration
  for (const file of cssFiles) {
    const css = readSource(file)
    const opens = (css.match(/\{/g) || []).length
    const closes = (css.match(/\}/g) || []).length
    assert.equal(opens, closes, `${file} has balanced CSS blocks (${opens} open vs ${closes} close)`)
    const dup = [...css.matchAll(/([a-z-]+)\s*:\s*\1\s*:/g)].map(m => m[0])
    assert.deepEqual(dup, [], `${file} declares no property twice in one declaration (the duplicate drops the whole declaration): ${dup.join(', ')}`)
    // Malformed declaration debris: `!important` or a bare unit after a statement
    // separator is never valid CSS — browsers and esbuild silently drop it. This
    // is the P0 bug class (`background:background:` was found the same way).
    const debris = [...css.matchAll(/;\s*!important\b/g), ...css.matchAll(/;\s*(?:px|em|rem|%|vh|vw|s|ms)\s*[;]/g)].map(m => m[0])
    assert.deepEqual(debris, [], `${file} carries malformed declaration debris: ${debris.join(', ')}`)
  }
  // ② type stays static: no clamp()/calc() sizes, and every px size on the ladder
  for (const file of cssFiles) {
    const css = readSource(file)
    const dynamic = [...css.matchAll(/font-size\s*:\s*(?:clamp|calc|min|max)\(/g)].map(m => m[0])
    assert.deepEqual(dynamic, [], `${file} keeps font sizes static (no clamp/calc): ${dynamic.join(', ')}`)
    const offLadder = [...css.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/g)]
      .map(m => Number(m[1]))
      .filter(v => ![12, 14, 16, 20, 24, 28].includes(v))
    assert.deepEqual(offLadder, [], `${file} keeps every px font size on the Arco ladder 12/14/16/20/24/28: ${offLadder.join(', ')}`)
    // The `font:` shorthand hides its size mid-value (and the ≥40px range was
    // invisible to the old regex) — the shorthand's first px number is the size.
    const shorthandOff = [...css.matchAll(/(?<![-a-z])font\s*:\s*(?!\s*(?:inherit|normal)[^a-z])[^;{}]*?(\d+(?:\.\d+)?)px/g)]
      .map(m => Number(m[1]))
      .filter(v => ![12, 14, 16, 20, 24, 28].includes(v))
    assert.deepEqual(shorthandOff, [], `${file} keeps the font shorthand size on the Arco ladder: ${shorthandOff.join(', ')}`)
  }
  // ④ color literals outside CSS: TSX/TS and index.html must ride the palette too.
  // No gray exemption here: a literal is either an official Arco stop or it is
  // not allowed. #ffffff / #000000 stay legal (pure ink/paper, no chroma to
  // place on a ramp).
  const sourceFiles = []
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.(tsx|ts)$/.test(entry.name)) sourceFiles.push(full)
    }
  }
  walk('src')
  const literals = []
  for (const file of [...sourceFiles, 'index.html']) {
    const src = readSource(file)
    for (const m of src.matchAll(/#([0-9a-fA-F]{6})\b/g)) literals.push([file, `#${m[1].toLowerCase()}`])
    for (const m of src.matchAll(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/g)) {
      const [r, g, b] = [m[1], m[2], m[3]].map(Number)
      literals.push([file, `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`])
    }
  }
  const offPalette = [...new Set(literals
    .filter(([, hex]) => !palette.has(hex) && hex !== '#ffffff' && hex !== '#000000')
    .map(([f, h]) => `${f}:${h}`))]
  assert.deepEqual(offPalette, [], `color literals in TSX/index.html ride the Arco palette: ${offPalette.join(', ')}`)
  // ⑤ z-index: every layer rides the --oy-z-* ladder (docs/design-system.md §6).
  // `auto` is the CSS keyword for "no stacking context", not a layer value, so
  // it stays legal. Every token defined on the ladder must have a call site —
  // a defined-but-unused token is the same violation as a bare value (§9.5).
  const definedLayers = new Set([...readSource('src/styles/tokens.css').matchAll(/(--oy-z-[a-z0-9-]+)\s*:/g)].map(m => m[1]))
  assert.ok(definedLayers.size >= 20, `the layer ladder is defined in tokens.css (${definedLayers.size} tiers)`)
  const usedLayers = new Set()
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/z-index\s*:\s*([^;}]+)/g)) {
      const raw = m[1].replace(/!important/g, '').trim()
      if (raw === 'auto') continue
      assert.ok(/^var\(--oy-z-[a-z0-9-]+\)$/.test(raw), `${file}: z-index ${raw} is a bare layer — ride var(--oy-z-*)`)
      usedLayers.add(raw.slice('var('.length, -1))
    }
    for (const m of css.matchAll(/var\((--oy-z-[a-z0-9-]+)\)/g)) usedLayers.add(m[1])
  }
  for (const token of definedLayers) {
    assert.ok(usedLayers.has(token), `the layer token ${token} is defined but unused — a dead token is the §9.5 violation too`)
  }
  // A bare zIndex style prop is the same violation as a bare z-index in CSS.
  for (const file of sourceFiles) {
    const src = readSource(file)
    const inline = [...src.matchAll(/zIndex\s*:\s*(['"`]?)([^'"}]+)\1/g)].map(m => m[2].trim()).filter(v => !/^var\(--oy-z-/.test(v))
    assert.deepEqual(inline, [], `${file}: no inline zIndex style — ride the --oy-z-* ladder: ${inline.join(', ')}`)
    // Inline type evades the CSS scans; the TSX channel keeps the same ladder.
    const inlineType = [...src.matchAll(/fontSize\s*:\s*['"`]?(\d+(?:\.\d+)?)/g)].map(m => Number(m[1])).filter(v => ![12, 14, 16, 20, 24, 28].includes(v))
    assert.deepEqual(inlineType, [], `${file}: inline fontSize rides the Arco ladder 12/14/16/20/24/28: ${inlineType.join(', ')}`)
  }
}

// ---- Chroma literals must sit on the Arco palette (2026-11-30) ----
// Every hex/rgb color in application CSS resolves to an official Arco stop
// (nearest hue+lightness within its family). No file is exempt: the media
// calibration surfaces (video-compare, workspace-audit) were folded onto the
// theme vocabulary in the same pass that removed the D7 dark-studio carve-out.
// Theme definition layers own their literals.
{
  const palette = new Set(JSON.parse(fs.readFileSync('scripts/arco-palette.json', 'utf8')))
  const neutrals = new Set(JSON.parse(fs.readFileSync('scripts/arco-neutral.json', 'utf8')))
  // Every literal must resolve to an official Arco stop or to the registered
  // neutral ladder (scripts/arco-neutral.json). The old rule let anything
  // within a 32-point grey band through, so ~80 tinted neutrals never
  // resolved to a stop — the "resolves to an official stop" claim was false.
  const stops = new Set([...palette, ...neutrals])
  // No file is exempt — the theme definition layers (themes.css, original-theme.css)
  // joined the sweep in the same pass that quantized the green/comfy themes onto
  // the Arco scale; scripts/arco-palette.json is the palette itself, not CSS.
  const files = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                 ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                 ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                 'src/components/ui/ui.css'].filter(f => f !== 'scripts/arco-palette.json')
  for (const file of files) {
    const css = readSource(file)
    // 3/4/6/8-digit hex and rgb()/rgba() in both the comma and the space
    // syntax — the old sweep only saw 6-digit hex and three bare numbers, so
    // 4/8-digit hex and named colors were invisible.
    const literals = []
    for (const m of css.matchAll(/#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{4}\b|#[0-9a-fA-F]{6}\b|rgba?\([^)]*\)/g)) {
      const t = m[0]
      let triple = null
      if (t.startsWith('#')) {
        const h = t.slice(1).toLowerCase()
        const six = h.length === 8 ? h.slice(0, 6) : h.length === 4 ? h.slice(0, 3).split('').map(c => c + c).join('') : h
        triple = `#${six}`
      } else {
        const nums = [...t.matchAll(/([\d.]+%?)/g)].map(x => x[1])
        if (nums.length < 3) continue
        const val = (n) => (n.endsWith('%') ? Math.round(parseFloat(n) * 255 / 100) : Math.round(parseFloat(n)))
        triple = `#${[val(nums[0]), val(nums[1]), val(nums[2])].map(v => v.toString(16).padStart(2, '0')).join('')}`
      }
      if (!stops.has(triple)) literals.push(t)
    }
    assert.deepEqual([...new Set(literals)], [], `${file} resolves every color literal to an official Arco stop or the registered neutral ladder: ${[...new Set(literals)].join(', ')}`)
    // Named color keywords never stand in for a token.
    const NAMED = /(?:^|[\s,(])(white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|cyan|magenta|brown|silver|gold|navy|teal|olive|maroon|aqua|fuchsia|coral|salmon|violet|indigo|turquoise|beige|ivory|lavender|plum|orchid|azure|crimson|tomato|chocolate|khaki)(?:[\s,)]|$)/
    const named = []
    for (const m of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      for (const d of m[2].matchAll(/(?<![\w-])([a-z-]+)\s*:\s*([^;{}]+)/g)) {
        if (d[1].startsWith('--')) continue
        if (NAMED.test(d[2])) named.push(`${d[1]}: ${d[2].trim()}`)
      }
    }
    assert.deepEqual([...new Set(named)], [], `${file} uses no named color keyword: ${[...new Set(named)].join(', ')}`)
  }
}

// ---- No exemption identity anywhere (2026-11-30) ----
// The per-file exemption system is gone: no "theme-exempt" markers, no dead
// literal fallbacks on the theme vocabulary (the vocabulary layers always
// define every token), and the oy foundation layer holds no color literals.
{
  const cssFiles = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                    ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                    ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                    'src/components/ui/ui.css']
  for (const file of cssFiles) {
    const css = readSource(file)
    assert.ok(!css.includes('theme-exempt'), `${file} carries no exemption marker`)
    const dead = [...css.matchAll(/var\(\s*--[a-z0-9-]+\s*,\s*[^)]*\)/g)]
      .filter(m => /#[0-9a-fA-F]{3,8}\b|rgba?\(|:\s*(?:white|black)\b/i.test(m[0]))
      .map(m => m[0])
    assert.deepEqual([...new Set(dead)], [], `${file} uses no literal fallback on the theme vocabulary: ${[...new Set(dead)].join(', ')}`)
  }
  const tokens = readSource('src/styles/tokens.css')
  for (const name of ['--oy-bg', '--oy-panel', '--oy-panel-raised', '--oy-elevated', '--oy-border', '--oy-border-strong', '--oy-hover', '--oy-selected', '--oy-text', '--oy-muted', '--oy-muted-2', '--oy-accent', '--oy-accent-hover', '--oy-success', '--oy-warning', '--oy-danger', '--oy-focus']) {
    const value = tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim()
    assert.ok(value && value.startsWith('var('), `tokens.css ${name} aliases the theme vocabulary, got ${value}`)
  }
  assert.ok(/--oy-hover:\s*var\(--surface-2\)/.test(tokens) && /--oy-selected:\s*var\(--surface-2\)/.test(tokens), 'menu/tab highlight rides the neutral fill-2 (Arco dropdown idiom)')
}

// ---- Arco 排版/微交互刻度（2026-11-30 组件合规审计） ----
// Arco 编译产物实测：字重只有 400/500/600；行高 1.5715（正文）+ 标题档
// {16:1.5, 20:1.4, 24:1.33, 28:1.29} + 控件像素档 {24,28,32,36}；过渡时长
// {0.1,0.2,0.3,0.4}s（主打 all .1s cubic-bezier(0,0,1,1)）；几乎不用
// letter-spacing；禁用态透明度 0.4；非零边框宽度 ≤2px。
{
  const cssFiles = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                    ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                    ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                    'src/components/ui/ui.css']
  const TITLE_LH = new Set(['1.23', '1.25', '1.29', '1.33', '1.4', '1.5'])
  const CONTROL_LH = new Set(['24px', '28px', '32px', '36px'])
  for (const file of cssFiles) {
    const css = readSource(file)
    assert.ok(!css.includes('--action-from'), `${file} does not resurrect the retired --action-from`)
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map(m => m[1].replace(/!important/g, '').trim())
    for (const w of weights) assert.ok(['400', '500', '600', 'normal', 'inherit', 'bolder'].includes(w), `${file}: font-weight ${w} is off the Arco weight scale (400/500/600)`)
    assert.ok(!/letter-spacing\s*:/.test(css), `${file} carries no letter-spacing (Arco does not track text)`)
    const lhs = [...css.matchAll(/line-height:\s*([^;}]+?);/g)].map(m => m[1].replace(/!important/g, '').trim())
    for (const lh of lhs) {
      assert.ok(lh === '1.5715' || lh === '1' || lh === '0' || TITLE_LH.has(lh) || CONTROL_LH.has(lh),
        `${file}: line-height ${lh} is off the Arco ladder (1.5715 body, title stops, control px)`)
    }
    // 时长是登记刻度，不是口口相传：过渡走项目阶梯 0.1/0.2/0.3/0.4s；动画走
    // Arco 官方动画时长集合（0.1/0.2/0.4/0.5/0.8/1/1.5/2s，编译产物实测）；
    // 环境循环族（studio-rainbow-flow 一类持续播放的装饰循环，docs §7）单独
    // 登记 4/7/10/11/12s。delay 是伪装的时长——绝对值走同一并集。`.01ms` 是
    // prefers-reduced-motion 的禁用习语。正则覆盖全部单位拼法：
    // .2s / 0.2s / 2.8s / 4s / 400ms / -.2s。
    const TRANSITION_LADDER = new Set(['0.1s', '0.2s', '0.3s', '0.4s', '100ms', '200ms', '300ms', '400ms'])
    const ANIMATION_LADDER = new Set(['0.1s', '0.2s', '0.4s', '0.5s', '0.8s', '1s', '1.5s', '2s'])
    const AMBIENT_LADDER = new Set(['4s', '7s', '10s', '11s', '12s'])
    for (const d of css.matchAll(/(?:transition|animation)[^;}]*/g)) {
      const isTransition = d[0].startsWith('transition')
      for (const s of d[0].matchAll(/(?<![\w.-])-?(?:\d+\.?\d*|\.\d+)(?:s|ms)\b/g)) {
        const abs = s[0].replace(/^-/, '')
        if (abs === '.01ms' || abs === '0.01ms') continue // prefers-reduced-motion 禁用习语
        const norm = abs.startsWith('.') ? `0${abs}` : abs
        const ok = isTransition ? TRANSITION_LADDER.has(norm)
          : TRANSITION_LADDER.has(norm) || ANIMATION_LADDER.has(norm) || AMBIENT_LADDER.has(norm)
        assert.ok(ok, `${file}: duration ${s[0]} in "${d[0].slice(0, 44)}" is off the declared motion ladders`)
      }
      // Easing must come from Arco's compiled curve family.
      for (const s of d[0].matchAll(/(cubic-bezier\([^)]*\)|ease-in-out|ease-in|ease-out|(?<![\w-])ease(?![\w-]))/g)) {
        const curve = (v) => v.replace(/\s+/g, '').toLowerCase()
        assert.ok(['cubic-bezier(0,0,1,1)', 'cubic-bezier(0.34,0.69,0.1,1)', 'cubic-bezier(0.3,1.3,0.3,1)'].includes(curve(s[0])),
          `${file}: easing ${s[0]} is off the Arco curve family`)
      }
    }
    // CSS triangle carets (transparent flanks) are geometry, not borders.
    const wideBorders = [...css.matchAll(/border-left:\s*([3-9]\d*)px\s+solid\s+(?!transparent)/g)]
    assert.ok(wideBorders.length === 0, `${file}: no accent bar wider than Arco's 2px border`)
  }
  // disabled opacity = Arco's 0.4
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/([^{}]*:disabled[^{}]*)\{([^{}]*)\}/g)) {
      for (const o of m[2].matchAll(/opacity:\s*([^;}]+)/g)) {
        assert.ok(o[1].trim() === '.4', `${file}: disabled rule uses the Arco disabled opacity 0.4, got ${o[1]}`)
      }
    }
  }
  // Flat primary CTAs: no gradient may ride the retired action pair
  for (const file of cssFiles) {
    const css = readSource(file)
    assert.ok(!/linear-gradient\([^)]*var\(--action/.test(css), `${file}: no linear-gradient on the action family (Arco buttons are flat)`)
  }
  // Primitive pins (Arco compiled geometry)
  {
    const ui = readSource('src/components/ui/ui.css')
    assert.ok(/\.ui-button \{[^}]*padding:0 15px/.test(ui), 'ui-button rides the Arco default padding 0 15px')
    assert.ok(/\.ui-button \{[^}]*font:400 14px\/1\.5715/.test(ui), 'ui-button rides the Arco default size (32px control, 14px text)')
    assert.ok(/\.ui-button \{[^}]*transition:all \.1s cubic-bezier\(0,0,1,1\)/.test(ui), 'ui-button rides the Arco transition curve')
    assert.ok(/\.ui-button-primary \{[^}]*background:var\(--accent\)/.test(ui), 'the primary button is flat accent (Arco color-6)')
    assert.ok(/\.ui-button-primary:hover:not\(:disabled\)\{background:var\(--accent-hover\)\}/.test(ui), 'the primary hover is the Arco 5-level stop')
    assert.ok(/\.ui-select-item,\.ui-menu-item\{[^}]*min-height:36px/.test(ui), 'menu items are 36px tall (Arco dropdown-menu-item)')
    assert.ok(/\.ui-select-item,\.ui-menu-item\{[^}]*padding:0 12px/.test(ui), 'menu items pad 0 12px (Arco dropdown-menu-item)')
    assert.ok(/\.ui-select-item,\.ui-menu-item\{[^}]*font-size:14px/.test(ui), 'menu items are 14px (Arco dropdown-menu-item)')
    assert.ok(/\.ui-select-item\[data-state='checked'\]\{font-weight:500\}/.test(ui), 'the checked item emphasizes via weight 500, not a hue (Arco select)')
    const polish = readSource('src/studio-polish.css')
    assert.ok(/\.page-heading h1 \{[^}]*line-height: 1\.4/.test(polish), 'the page title rides the Arco h5 line-height (20px/1.4)')
    // H3 视频回归全站统一 header（2026-12-02）：标准 titlebar（StudioTopBar）不再隐藏，
    // 页标题落在内容区标准 .page-heading（字号/行高走共享规则单一来源）。
    const vwcss = readSource('src/video-workspace.css')
    assert.ok(/\.video-shell-active > \.titlebar > :not\(\.studio-topbar\) \{ display: none !important; \}/.test(vwcss), 'the H3 shell shows the standard StudioTopBar header and hides the rest of the titlebar (single source, same rule as studio views)')
    assert.ok(!/\.video-shell-active > \.titlebar, \.video-shell-active > \.status-bar \{ display: none; \}/.test(vwcss), 'the H3 shell no longer hides the standard titlebar')
    assert.ok(/\.video-page-heading \{[^}]*margin: 0 0 12px;[^}]*padding: 0 2px 9px/.test(vwcss) && !/video-mode-identity/.test(vwcss), 'the H3 page heading rides the standard .page-heading anatomy inside the shell (title at the shared 24px gutter, no bespoke toolbar identity)')
    assert.ok(/\.video-workspace-shell \{[^}]*padding: var\(--oy-space-6\) var\(--oy-space-6\) 0/.test(vwcss), 'the H3 shell carries the shared 24px page gutter (one frame for every workspace)')

    // Linux 窗口按钮（2026-12-02）：Electron 的 WCO 在 Linux 只画底色不画按钮，
    // 主进程因此不启用 overlay，caption 按钮由 DOM 画进 gutter；Windows 保留
    // 原生 WCO，gutter 维持纯占位（.dom-window-controls 不挂类即回退占位形态）。
    assert.ok(/\.window-control \{[^}]*width: 46px;[^}]*color: var\(--muted\);/.test(vwcss), 'the Linux caption buttons ride the Windows caption metrics (46px wide, --muted symbol ink like nativeShellTheme)')
    assert.ok(/\.window-control-close:hover \{ background: color-mix\(in srgb, var\(--danger\) 78%, #000000\); color: #ffffff; \}/.test(vwcss), 'the close-button hover is the danger stop darkened onto white ink (native caption idiom, still inside the Arco vocabulary)')
    assert.ok(/\.dom-window-controls \.titlebar \{ padding-right: 0 !important; \}/.test(vwcss), 'with DOM caption buttons the titlebar drops the 156px WCO reservation so the buttons hug the window edge')
    assert.ok(/\.dom-window-controls \.studio-topbar \.video-window-gutter \{ width: auto; flex: 0 0 auto; \}/.test(vwcss), 'the DOM caption gutter auto-sizes to the buttons (the fixed 148px spacer is the native-WCO shape only)')
    // 草稿本两列底边（2026-12-02）：第一行 stretch 对齐，右栏网格吸收多余高度，
    // 「书写模型」卡底边与编辑器卡齐平——不再右栏短一截挂死空间。
    const scratchCss = readSource('src/scratchpad.css')
    assert.ok(/\.scratchpad-layout \{[^}]*align-items: stretch;/.test(scratchCss), 'the scratchpad two-column row stretches so the tool rail bottoms out with the editor card (no dead space under the rail)')
    assert.ok(/\.scratchpad-tools \{ grid-area: tools; display: grid; grid-template-rows: minmax\(0, 1fr\) auto;/.test(scratchCss), 'the scratchpad tool rail gives the spare height to the tool grid and pins the model card to auto (no hollow gap inside the rail)')
    // 多栏底边律（2026-12-02 普查 + 用户复核）：预览/监视器类短列一律走 sticky 短列律——
    // 短列随滚动钉住，容器保持原始尺寸；**禁止**用 stretch + flex:1 把空预览拉长凑底边
    // （用户复核否决：续接视频的播放器被拉成巨大空框）。只有卡片型栏位（草稿本工具栏）可分摊。
    const contCss = readSource('src/components/continue-workspace.css')
    const photoCss = readSource('src/components/photo-edit.css')
    assert.ok(/\.continue-editor>\.continue-live-monitor\{[^}]*position:sticky/.test(contCss), 'the continue live monitor rides the sticky short-column law (keeps its own size, follows the scroll) instead of stretching')
    assert.ok(!/\.continue-editor\{[^}]*align-items:stretch/.test(contCss), 'the continue editor row never stretches its preview column (a stretched player is a giant empty box)')
    assert.ok(!/\.continue-preview\{[^}]*max-height:none/.test(contCss), 'the continue preview keeps its height clamp (no stretch-driven override)')
    assert.ok(/@media\(min-width:901px\)\{\.photo-edit-right\{[^}]*position:sticky/.test(photoCss), 'the photo-edit right rail rides the sticky short-column law (result stage keeps its natural height)')
    assert.ok(!/\.photo-edit-grid\{[^}]*align-items:stretch/.test(photoCss), 'the photo-edit grid never stretches its result column (an empty result stage must not grow to meet the left cards)')
    assert.ok(!/\.photo-edit-result-stage\{[^}]*height:100%/.test(photoCss), 'the photo-edit result stage keeps its own min-height (no stretch-driven override)')
    assert.ok(/\.no-window-caption \.titlebar \{ padding-right: 0 !important; \}/.test(vwcss) && /\.no-window-caption \.studio-topbar \.video-window-gutter \{ display: none; \}/.test(vwcss), 'macOS and browsers carry no caption: the reserved gutter collapses so the header extends to the right edge (no fake window buttons)')
    const wcoApp = readSource('src/App.tsx')
    assert.ok(/function WindowControls\(\)/.test(wcoApp) && /<span className="video-window-gutter"><WindowControls \/><\/span>/.test(wcoApp) && wcoApp.includes("getWindowControls().then"), 'StudioTopBar mounts the WindowControls component in the reserved gutter (Linux renders caption buttons there; other platforms render nothing)')
    assert.ok(wcoApp.includes("else if (!controls.reserved) document.documentElement.classList.add('no-window-caption')"), 'the platform routing is three-way: Linux DOM buttons, Windows native reservation, everything else collapses the gutter')

    // 页面外框一条（2026-12-02 页边距统一）：全站只有 shell-and-controls.css 这一处
    // 页框定义；页型工作区一律带 .standard-page 进来，任何屏幕不得自订外框内缩。
    // H3 视频的全出血壳与影片剪辑的内嵌壳的 24px 也属同一条（在各自有效层）。
    const shellCss = readSource('src/styles/shell-and-controls.css')
    assert.ok(/\.create-page, \.standard-page \{ width: min\(1720px, 100%\); min-height: 100%; margin-inline: auto; padding: var\(--oy-space-6\) var\(--oy-space-6\) var\(--oy-space-8\); \}/.test(shellCss), 'the page frame law stays single-source in shell-and-controls.css (24px gutter from the scale)')
    assert.ok(/\.page-heading > :first-child \{ align-self: flex-start; \}/.test(shellCss), 'the page title block owns the heading origin (flex-start, not centred against a taller action slot)')
    for (const [file, cls] of [
      ['src/components/ltx-ripple.css', 'ripple-workspace'],
      ['src/components/photo-edit.css', 'photo-edit-workspace'],
      ['src/components/continue-workspace.css', 'continue-workspace'],
      ['src/scratchpad.css', 'scratchpad-workspace'],
    ]) {
      const css = readSource(file)
      const base = css.split('@media')[0]
      const m = base.match(new RegExp('\\.' + cls + '\\s*\\{([^}]*)\\}'))
      assert.ok(m && !/padding/.test(m[1]) && !/(^|[^-])width\s*:/.test(m[1]) && !/max-width/.test(m[1]) && !/margin/.test(m[1]), `${cls} declares no private page frame (padding/width/margin live in .standard-page)`)
    }
    const rippleTs = readSource('src/components/LtxRippleWorkspace.tsx')
    const photoTs = readSource('src/components/PhotoEditWorkspace.tsx')
    const contTs = readSource('src/components/ContinueWorkspace.tsx')
    const scratchTs = readSource('src/components/ScratchpadWorkspace.tsx')
    for (const [name, src] of [['LTX Ripple', rippleTs], ['图片编辑', photoTs], ['续接视频', contTs], ['草稿本', scratchTs]]) {
      assert.ok(/className="standard-page /.test(src) || /className=\{`standard-page /.test(src), `${name} reaches the page frame law through .standard-page`)
    }
    const clipCss = readSource('src/production-workspace.css')
    assert.ok(/\.clip-master-workspace \{ position:fixed; inset:48px 0 28px var\(--sidebar\); z-index:var\(--oy-z-panel\); background:var\(--bg\); display:flex; flex-direction:column; padding:var\(--oy-space-6\);/.test(clipCss), 'the clip master frame rides the shared 24px gutter (not a private 12/18px)')
    const movieCss = readSource('src/movie-workspace.css')
    assert.ok(/\.movie-integrated:not\(\[hidden\]\) \{ height: 100%; display: grid; grid-template-rows: auto minmax\(0, 1fr\); overflow: hidden; padding: var\(--oy-space-6\) var\(--oy-space-6\) 0; \}/.test(movieCss), 'the movie shell carries the shared 24px page gutter')
    assert.ok(!/\.movie-workspace-heading/.test(movieCss), 'the movie heading markup rides the standard .page-heading (no bespoke heading class left in CSS)')
    // 生效层（original-theme !important）必须与两行布局一致：单行是 titlebar 被隐藏时代的旧形状，
    // 会让 main-area 顶到 y=0、页头被 titlebar 盖住（2026-12-02 实测回归过一次）。
    const origTheme = readSource('src/original-theme.css')
    assert.ok(/\.app-shell\.video-shell-active \{[^}]*grid-template: 48px minmax\(0,1fr\) \/ var\(--sidebar\) minmax\(0,1fr\) !important;[^}]*\}/.test(origTheme.replace(/\n\s*/g, ' ')) && !/grid-row:1 !important/.test(origTheme.slice(origTheme.indexOf('.video-shell-active > .main-area'), origTheme.indexOf('.video-shell-active > .main-area') + 90)), 'the winning layer pins the two-row video shell (48px header + main area) so the page heading is not covered by the titlebar')
    const cmp = readSource('src/components/video-compare.css')
    assert.ok(/\.video-compare-heading h2 \{[^}]*font-size: 28px/.test(cmp), 'the compare heading rides the Arco h3 stop (28px, not a clamp)')
    // Button primitives: every cascade layer must carry the same Arco shape,
    // because the !important layer in original-theme.css wins at runtime.
    const orig = readSource('src/original-theme.css')
    assert.ok(/--oy-hover:var\(--surface-2\) !important/.test(orig) && /--oy-selected:var\(--surface-2\) !important/.test(orig), 'the winning alias layer keeps hover/selected neutral (fill-2, Arco menu idiom)')
    assert.ok(!/--oy-accent-hover:var\(--accent\) !important/.test(orig), 'the winning alias layer must not flatten accent-hover into accent')
    assert.ok(/\.ui-button-primary \{[^}]*border-radius:2px !important/.test(orig) || /\.app-shell \.primary-button, \.primary-button, \.ui-button-primary \{[^}]*border-radius:2px !important/.test(orig), 'the !important layer pins the primary radius at 2px (Arco radius-small)')
    assert.ok(/:not\(:disabled\),[^}]*\{[^}]*background:var\(--accent-hover\) !important/.test(orig), 'the !important layer lets the primary hover reach the 5-level stop')
    assert.ok(/\.primary-button:disabled \{[^}]*background:var\(--accent-soft\) !important/.test(orig), 'the primary disabled state is a washed accent (Arco light-3 idiom), not a gray swap')
    const cw = readSource('src/styles/creation-workspaces.css')
    assert.ok(/\.primary-button, \.secondary-button, \.danger-button \{[^}]*padding: 0 15px[^}]*border-radius: 2px[^}]*font-size: 14px[^}]*font-weight: 400/.test(cw), 'the creation-layer button primitive carries the Arco default shape (32/14px/0 15px/2px/400)')
    const wt = readSource('src/workspace-theme.css')
    assert.ok(/\.primary-button, \.secondary-button, \.danger-button \{[^}]*border-radius: 2px[^}]*font-size: 14px/.test(wt), 'the workspace-theme button primitive matches the Arco default shape')
    // Scratchpad controls (2026-11-30 red-box audit)
    const sc = readSource('src/scratchpad.css')
    assert.ok(/\.scratchpad-canvas header button, \.scratchpad-compiler header button \{[^}]*min-height: 28px;[^}]*padding: 0 15px;[^}]*border-radius: 2px;[^}]*font-size: 14px/.test(sc), 'scratchpad panel buttons ride the Arco small shape (28/14px/0 15px/2px)')
    assert.ok(/\.scratchpad-model select \{[^}]*padding: 0 12px;[^}]*border-radius: 2px;[^}]*font-size: 14px/.test(sc), 'the model select pads 0 12px at 14px (Arco select)')
    assert.ok(/\.scratchpad-duration input \{[^}]*padding: 0 12px;[^}]*border-radius: 2px/.test(sc), 'the duration input pads 0 12px (Arco input)')
    const sys = readSource('src/studio-system.css')
    assert.ok(/\.studio-topbar-find \{[^}]*padding: 0 12px;[^}]*border-radius: 2px/.test(sys), 'the topbar find control pads 0 12px at radius 2')
    assert.ok(/\.compare-titlebar-button \{[^}]*align-self: center;[^}]*padding: 0 12px;[^}]*border-radius: 2px;[^}]*font-size: 14px; font-weight: 400/.test(cmp), 'the topbar compare button centers at 32px (not bar-stretched) with the Arco text shape')
  }
}

// ---- Control heights ride the Arco ladder (24/28/32/36, 4px steps) ----
// The legacy layers carried nine adjacent heights (30..39) across three
// parallel standards (production 38 / creation 34 / menus 30). They are
// re-quantized onto the ladder; fractional computed heights are content-driven.
{
  const tokens = readSource('src/styles/tokens.css')
  assert.ok(/--oy-control-sm:\s*28px/.test(tokens), 'control sm tier is 28px')
  assert.ok(/--oy-control:\s*32px/.test(tokens), 'control default tier is 32px')
  assert.ok(/--oy-control-lg:\s*36px/.test(tokens), 'control lg tier is 36px')
  const files = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                 ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                 ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                 'src/components/ui/ui.css']
  assert.ok(files.length > 20, 'height sweep covers the stylesheet set')
  for (const file of files) {
    const css = readSource(file)
    const bad = [...css.matchAll(/(?:min-)?height:\s*3[01345789]px/g)] // control range 30-39: only 32/36 are on the ladder; sub-30 values are pixel-tuned micro-elements (timeline zone)
    assert.deepEqual(bad.map(m => m[0]), [], `${file} keeps control heights on the 4px ladder (24/28/32/36): ${bad.map(m => m[0]).join(', ')}`)
    // Two-sided ladder. A control height must be an Arco button size
    // (24/28/32/36), the row tier (40 — Arco's vertical menu item) or the
    // declared mobile touch band (44). Sub-24 values belong to the micro
    // family; tiles and text areas are content-driven and ride their own
    // registered lists. Before this the sweep only looked at 30-39, so
    // sub-30 and 40+ controls were invisible.
    const CONTROL_LADDER = new Set([24, 28, 32, 36])
    const ROW_HEIGHT = 40
    const MOBILE_TOUCH = 44
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1], body = m[2]
      const subject = controlSubject(sel)
      if (!subject) continue
      if (nativeWidget(sel)) continue
      if (subject === 'textarea' || subject.endsWith('textarea')) continue
      if (TILE_WHITELIST.some(sig => sel.includes(sig))) continue
      for (const h of body.matchAll(/(?<![-\w])(min-height|max-height|height)\s*:\s*(\d+)px/g)) {
        const v = Number(h[2])
        // The mobile band carries the row tier (40) next to the touch band
        // (44): a phone menu row is a row, a phone action is a touch target.
        const mobile = file.endsWith('movie-and-mobile.css') || /\.mobile/.test(sel)
        if (CONTROL_LADDER.has(v)) continue
        if (v === ROW_HEIGHT && (ROW_WHITELIST.some(sig => sel.includes(sig)) || mobile)) continue
        if (v === MOBILE_TOUCH && mobile) continue
        if (v < 24 && MICRO_WHITELIST.some(sig => sel.includes(sig))) continue
        assert.fail(`${file}: control height ${v}px is off the ladder (24/28/32/36), the row tier (40) and the mobile band (44): ${sel.trim().slice(0, 90)}`)
      }
    }
  }
}

// ---- Neutral chrome, data-layer identity (D15) ----
// 框架中性：工作区身份色（衣橱粉紫/发型紫/地点青/音乐绿）已从框架层删除，
// 交互一律走主题 accent；身份色只保留在数据层（剪辑窗时间线紫、播放头金）。
{
  const themes = readSource('src/styles/themes.css')
  for (const token of ['--asset-wardrobe-tone', '--asset-hair-tone', '--asset-location-tone', '--music-accent', '--music-green']) {
    assert.ok(!themes.includes(`${token}:`), `themes.css must not define the retired identity token ${token}`)
  }
  const movie = readSource('src/styles/movie-and-mobile.css')
  assert.ok(/\.wardrobe-studio, \.hair-studio, \.location-studio \{ --asset-tone: var\(--accent\); --asset-soft: var\(--accent-soft\); \}/.test(movie), 'the asset studios ride the theme accent like character-studio')
  const feature = readSource('src/styles/feature-workspaces.css')
  assert.ok(!feature.includes('--accent: var(--music-accent)'), 'the music workspace must not re-point the page accent')
  assert.ok(!feature.includes('--music-green'), 'no legacy spotify-green pins may remain')
  for (const file of ['src/styles/visual-system.css', 'src/styles/creation-workspaces.css', 'src/styles/shell-and-controls.css', 'src/studio-polish.css']) {
    const css = readSource(file)
    assert.ok(!/--asset-(wardrobe|hair|location)-tone/.test(css), `${file} must not reference retired identity tones`)
  }
}

// ---- Emphasis ink is opaque (readable as text) ----
{
  const themes = readSource('src/styles/themes.css')
  const values = [...themes.matchAll(/--check-tint:\s*([^;]+);/g)].map((match) => match[1].trim())
  assert.ok(values.length >= 4, 'every theme defines --check-tint')
  for (const value of values) {
    assert.ok(!/\//.test(value) && !/^#[0-9a-f]{8}$/i.test(value), `--check-tint must be opaque (it is used as a text color), got ${value}`)
  }
}

// ---- Semantic status hues sit on the Arco scale, unified across dark themes ----
// The pre-branch green/comfy status hues were off-scale one-offs; every dark
// theme now takes the Arco dark 6-level stops (orange #FF9626 / red #F76965 /
// green #27C346), and the light theme keeps its own light-scale stops.
{
  const themes = readSource('src/styles/themes.css')
  const root = themes.slice(themes.indexOf(':root'), themes.indexOf('}', themes.indexOf(':root')))
  assert.ok(/--warning:\s*#ff9626/.test(root), 'the shared status layer uses the Arco dark orange stop')
  assert.ok(/--danger:\s*#f76965/.test(root), 'the shared status layer uses the Arco dark red stop')
  assert.ok(/--success:\s*#27c346/.test(root), 'the shared status layer uses the Arco dark green stop')
  const lightBody = themes.slice(themes.indexOf('html[data-theme="light"]'))
  assert.ok(/--warning:\s*#ff7d00/.test(lightBody), 'light keeps the Arco light orange stop')
  assert.ok(/--danger:\s*#cb272d/.test(lightBody), 'light keeps the Arco light red-7 stop')
  assert.ok(/--success:\s*#00b42a/.test(lightBody), 'light keeps the Arco light green stop')
}

// ---- Detached media windows follow the theme (2026-11-30: no D7) ----
{
  const themes = readSource('src/styles/themes.css')
  const lightStart = themes.indexOf('html[data-theme="light"]')
  assert.ok(!/preview-popout-document/.test(themes.slice(lightStart)), 'the light theme does not pin a detached media palette')
  const shellTheme = readSource('electron/nativeShellTheme.ts')
  assert.ok(!/PREVIEW_MONITOR_SHELL/.test(shellTheme), 'there is no dark media shell any more')
  assert.ok(!/previewMonitor/.test(shellTheme), 'the native shell has no media-window branch')
  const main = readSource('electron/main.ts')
  assert.ok(!/PREVIEW_MONITOR_SHELL/.test(main), 'no window is created with the dark media shell')
}

// ---- Media popouts carry the theme id (renderer) ----
{
  const app = readSource('src/App.tsx')
  const videoPopout = app.slice(app.indexOf("'davai-video-preview'"), app.indexOf("'davai-video-preview'") + 1200)
  assert.ok(videoPopout.includes('preview-popout-document'), 'the video preview popout marks its document')
  assert.ok(app.includes('dataset.theme'), 'the popouts still carry the theme id (theme sync)')
}

// ---- Native shell: media windows keep the dark chrome, windows are themed at creation ----
{
  const main = readSource('electron/main.ts')
  const didCreate = main.slice(main.indexOf("on('did-create-window'"), main.indexOf("on('did-create-window'") + 800)
  assert.ok(!didCreate.includes('frameName'), 'did-create-window does not branch on the frame name — every popout takes the theme')
  assert.ok(/shellFor\(settings\.theme\)/.test(didCreate), 'did-create-window applies the themed shell to every popout')
  assert.ok(readSource('src/App.tsx').includes("'davai-video-preview'"), 'the video preview popout is opened from the renderer')

  const studioWindow = main.slice(main.indexOf('function createWindow()'), main.indexOf('function createWindow()') + 900)
  assert.ok(!/backgroundColor:\s*'#0c100e'/.test(studioWindow), 'the studio window is created with the themed background (no green flash)')
  const movieWindow = main.slice(main.indexOf('function createMovieEditorWindow()'), main.indexOf('function createMovieEditorWindow()') + 900)
  assert.ok(!/backgroundColor:\s*'#171719'/.test(movieWindow), 'the movie editor window is created with the themed background')
}

// ---- LAN browser companion follows the studio theme ----
{
  const app = readSource('src/App.tsx')
  const lanEffect = app.slice(app.indexOf("'/api/lan/appearance'") - 1200, app.indexOf("'/api/lan/appearance'") + 400)
  assert.ok(!/typeof window\.minimax\?\.setNativeTheme === 'function'/.test(lanEffect), 'the LAN appearance fetch is not gated on the mock bridge (the mock defines the same function)')
  assert.ok(/Electron/.test(lanEffect), 'the LAN appearance fetch detects the Electron runtime')
}

// ---- Green-theme fidelity: the cleanup may not re-tint non-blue emphasis ----
// The pre-branch baseline styled these elements white/muted/neutral. Mapping
// them to the interactive-accent token silently recolored them (found by the
// base-vs-branch computed-color diff after review).
{
  const video = readSource('src/video-workspace.css')
  // Headings and labels that were white/near-white in the baseline stay text-colored.
  assert.ok(!/\.video-workflow-intro h2\s*\{[^}]*--info-accent/.test(video), 'the workflow intro heading keeps its baseline white (not the accent)')
  assert.ok(!/\.video-step-control strong\s*\{[^}]*--info-accent/.test(video), 'the step-control heading keeps its baseline white')
  assert.ok(!/\.video-quality-note strong\s*\{[^}]*--info-accent/.test(video), 'the quality-note heading keeps its baseline white')
  assert.ok(!/\.video-asset-empty strong\s*\{[^}]*--info-accent/.test(video), 'the asset-empty heading keeps its baseline white')
  assert.ok(!/\.video-workspace-switcher\s*\{[^}]*--info-accent/.test(video), 'the workspace switcher keeps its baseline ink')
  // Labels that were muted in the baseline stay muted.
  assert.ok(/\.video-pipeline-state\s*\{[^}]*color:\s*var\(--muted\)/.test(video), 'the pipeline state chip keeps its baseline muted ink')
  assert.ok(/\.video-page-heading p\s*\{[^}]*color:\s*var\(--muted\)/.test(video), 'the H3 page-heading subtitle keeps its baseline muted ink')
  // Field borders were neutral blue-grays in the baseline, not accents.
  const workstation = readSource('src/styles/workstation.css')
  assert.ok(!/\.field-border:\s*var\(--info-accent\)/.test(workstation), 'field borders stay neutral (not the accent)')
}

// ---- Badges follow the theme accent/status hues (Arco 数据色板, Phase 4) ----
// The old baseline pinned literal pill colors (#174a70 lime etc.); the pills now
// derive from --accent/--warning/--success/--danger with a neutral ink, because
// 12px pill text cannot carry the hue and keep AA on a light ground (documented
// deviation, docs/design-system.md).
{
  const ui = readSource('src/components/ui/ui.css')
  assert.ok(/\.ui-badge-warning\{[^}]*var\(--warning\)/.test(ui), 'the warning badge derives from the theme warning hue')
  assert.ok(/\.ui-badge-primary\{[^}]*var\(--accent-soft\)/.test(ui), 'the primary badge derives from the theme accent')
  assert.ok(/\.ui-badge-success\{[^}]*var\(--success\)/.test(ui), 'the success badge derives from the theme success hue')
  assert.ok(/\.ui-badge-danger\{[^}]*var\(--danger\)/.test(ui), 'the danger badge derives from the theme danger hue')
  assert.ok(!/#174a70|#4d3a23|#164b38|#785c35/.test(ui), 'no baseline pill literals remain in the badge family')
  const original = readSource('src/original-theme.css')
  assert.ok(!/\.ui-badge-primary\s*\{[^}]*#567a32/.test(original), 'the retheming layer no longer pins a lime primary badge')
  // Data-layer identity sits on the Arco scale (dark-6 / light-7); the retired
  // framework tones (wardrobe/hair/location/music) must stay deleted.
  const themes = readSource('src/styles/themes.css')
  assert.ok(/--identity-movie:\s*#8e51da/.test(themes), 'the movie identity is purple dark-6')
  assert.ok(/--playhead:\s*#f9cc44/.test(themes), 'the playhead is gold dark-6')
  const lightBlock = themes.slice(themes.indexOf('html[data-theme="light"] {'))
  assert.ok(/--identity-movie:\s*#551db0/.test(lightBlock), 'the light movie identity is purple light-7')
  assert.ok(/--playhead:\s*#cc9213/.test(lightBlock), 'the light playhead is gold light-7')
  // The status inks resolve to the per-theme status hues so the legacy
  // fallback literals stop painting non-theme greens/reds.
  assert.ok(/--status-ok:\s*var\(--success\)/.test(themes), '--status-ok resolves to the theme success hue')
  assert.ok(/--status-err:\s*var\(--danger\)/.test(themes), '--status-err resolves to the theme danger hue')
}

// ---- Danger buttons keep their baseline soft-danger treatment ----
{
  const production = readSource('src/production-workspace.css')
  assert.ok(!/\.danger-button\s*\{[^}]*var\(--danger,\s*var\(--danger/.test(production), 'the danger button does not self-reference --danger')
  assert.ok(/\.danger-button\s*\{[^}]*color-mix\(in srgb,\s*var\(--danger\)/.test(production), 'the danger button keeps its soft translucent treatment per theme')
  const branchCreation = readSource('src/styles/creation-workspaces.css')
  assert.ok(!/\.danger-button\s*\{[^}]*background:\s*var\(--danger\)/.test(branchCreation), 'creation danger buttons keep the translucent treatment, not a solid fill')
}

// ---- Ground-contrast invariants ----
// A runtime contrast sweep (every view x every theme) found text painted in
// the ground color of its own surface: the LTX Ripple and photo-edit pages
// carry a hardcoded light ink while the light theme's ground is pale, and the
// character studio's primary-preview caption sits on a fixed dark figure.
// These assertions pin the invariants that keep that from coming back.
{
  const themes = readSource('src/styles/themes.css')
  const refresh = readSource('src/styles/studio-refresh.css')

  const hexOf = (value) => {
    const m = /^#([0-9a-f]{6})$/i.exec(String(value).trim())
    return m ? `#${m[1].toLowerCase()}` : null
  }
  const blockBody = (css, startIndex) => {
    const open = css.indexOf('{', startIndex)
    let depth = 0
    for (let i = open; i < css.length; i++) {
      if (css[i] === '{') depth++
      else if (css[i] === '}') { depth--; if (depth === 0) return css.slice(open + 1, i) }
    }
    return ''
  }
  const declarations = (body) => {
    const map = new Map()
    for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) map.set(m[1], m[2].replace(/!important$/i, '').trim())
    return map
  }
  const merge = (...maps) => {
    const out = new Map()
    for (const map of maps) for (const [k, v] of map) out.set(k, v)
    return out
  }
  const themeBlocks = (id) => {
    const tokens = new Map()
    const re = new RegExp(`html\\[data-theme="${id}"\\][^{]*\\{`, 'g')
    let match
    while ((match = re.exec(themes))) {
      for (const [k, v] of declarations(blockBody(themes, match.index))) tokens.set(k, v)
    }
    return tokens
  }
  const themesRoot = declarations(blockBody(themes, themes.indexOf(':root')))
  const greenRoot = declarations(blockBody(refresh, refresh.indexOf(':root')))
  const palette = {
    green: merge(greenRoot, themesRoot),
    blue: merge(themesRoot, themeBlocks('blue')),
    comfy: merge(themesRoot, themeBlocks('comfy')),
    light: merge(themesRoot, themeBlocks('light')),
  }
  const resolve = (tokens, name, seen = new Set()) => {
    if (!tokens.has(name) || seen.has(name)) return null
    seen.add(name)
    const raw = tokens.get(name)
    const ref = /^var\(\s*(--[a-z0-9-]+)/i.exec(raw)
    if (ref) return resolve(tokens, ref[1], seen)
    return hexOf(raw)
  }
  const luminance = (hex) => {
    const channels = [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => {
    const l1 = luminance(a)
    const l2 = luminance(b)
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
  }

  // The faintest ink is asserted on the elevated text ground (--surface-2),
  // not the pressed tier: Arco's text roles are specced on page/paper/fill
  // grounds, and this product's pressed tier is a hover state, not a text home.
  for (const id of ['green', 'blue', 'comfy', 'light']) {
    const tokens = palette[id]
    const surface2 = resolve(tokens, '--surface-2')
    const muted2 = resolve(tokens, '--muted-2')
    assert.ok(surface2 && muted2, `${id}: --surface-2 and --muted-2 resolve to hex colors`)
    const ratio = contrast(muted2, surface2)
    assert.ok(ratio >= 4.5, `${id}: --muted-2 (${muted2}) passes AA-normal on --surface-2 (${surface2}) — ${ratio.toFixed(2)}:1`)
    const successInk = resolve(tokens, '--success-ink')
    const surface = resolve(tokens, '--surface')
    assert.ok(successInk, `${id}: --success-ink is defined`)
    const successRatio = contrast(successInk, surface)
    assert.ok(successRatio >= 4.5, `${id}: --success-ink (${successInk}) passes AA-normal on --surface (${surface}) — ${successRatio.toFixed(2)}:1`)
  }

  {
    const light = palette.light
    // arcoblue-6 as text sits on the page ground and the paper (selected rows,
    // links, chips) — not on the pressed tier, so AA is asserted on the grounds
    // it actually renders on. Arco's own primary is not held to AA on gray-3.
    const bgLight = resolve(light, '--bg')
    const surfaceLight = resolve(light, '--surface')
    const accent = resolve(light, '--accent')
    for (const ground of [bgLight, surfaceLight]) {
      const accentRatio = contrast(accent, ground)
      assert.ok(accentRatio >= 4.5, `light: --accent (${accent}) passes AA-normal on ${ground} — ${accentRatio.toFixed(2)}:1`)
    }
    const bg = resolve(light, '--bg')
    // The light page ground carries a soft green glow, so the secondary ink
    // has to read on the tinted ground too, not only on the flat background.
    const tintedGround = '#cadedb'
    const muted = resolve(light, '--muted')
    assert.ok(muted, 'light: --muted is defined')
    for (const ground of [bg, resolve(light, '--surface-2'), tintedGround]) {
      const ratio = contrast(muted, ground)
      assert.ok(ratio >= 4.5, `light: --muted (${muted}) passes AA-normal on the page ground (${ground}) — ${ratio.toFixed(2)}:1`)
    }
    const emptySurface = resolve(light, '--preview-empty-surface')
    assert.ok(emptySurface, 'light: --preview-empty-surface is defined')
    const previewInk = resolve(light, '--preview-ink')
    const emptyRatio = contrast(previewInk, emptySurface)
    assert.ok(emptyRatio >= 4.5, `light: the preview empty-state card (${emptySurface}) keeps a readable ink (${previewInk}) — ${emptyRatio.toFixed(2)}:1`)
    for (const id of ['green', 'blue', 'comfy']) {
      const tokens = palette[id]
      const surface2 = resolve(tokens, '--surface-2')
      const previewInkId = resolve(tokens, '--preview-ink')
      const ratio = contrast(previewInkId, surface2)
      assert.ok(ratio >= 4.5, `${id}: the preview empty-state card keeps a readable ink (${previewInkId} on ${surface2}) — ${ratio.toFixed(2)}:1`)
    }
  }

  // Tool workspaces that keep their own palette still follow the theme ground.
  const ripple = readSource('src/components/ltx-ripple.css')
  const photo = readSource('src/components/photo-edit.css')
  assert.ok(/\.ripple-workspace\{[^}]*color:var\(--text/.test(ripple), 'the Ripple page text follows the theme ground')
  assert.ok(/\.photo-edit-workspace\{[^}]*color:var\(--text/.test(photo), 'the photo-edit page text follows the theme ground')
  // The tool workspaces are normal themed panels (2026-11-30): cards follow
  // the theme, the media frames (video/image stages) stay dark as content
  // surfaces. The card ink is therefore the theme's own ink.
  assert.ok(/\.ripple-card\{[^}]*color:var\(--tool-ink/.test(ripple), 'the Ripple card declares the themed card ink')
  assert.ok(/\.photo-edit-card\{[^}]*color:var\(--tool-ink/.test(photo), 'the photo-edit card declares the themed card ink')
  assert.ok(/\.photo-edit-back\{[^}]*color:var\(--tool-ink-muted/.test(photo), 'the photo-edit back link uses the muted card ink')

  // --tool-ink aliases the theme text in every theme; the card ground is the
  // themed panel gradient, so the ink must pass AA there in all four themes.
  for (const id of ['green', 'blue', 'comfy', 'light']) {
    const ink = resolve(palette[id], '--tool-ink')
    assert.ok(ink, `${id}: --tool-ink is defined`)
    for (const stop of ['--ripple-card-from', '--ripple-card-to', '--tool-card-from', '--tool-card-to']) {
      const ground = resolve(palette[id], stop)
      assert.ok(ground, `${id}: ${stop} is defined`)
      const ratio = contrast(ink, ground)
      assert.ok(ratio >= 4.5, `${id}: --tool-ink (${ink}) passes AA-normal on ${stop} (${ground}) — ${ratio.toFixed(2)}:1`)
    }
  }

  // Arco's chip idiom (2026-11-30): the soft accent fill pairs with the chip
  // ink — dark themes use the 20%-alpha accent fill with near-white text,
  // the light theme the solid arcoblue-1 fill with the arcoblue-7 ink. The
  // pairing is asserted composited over the surface in all four themes:
  // "on-palette" alone let 12px numerals rot on saturated navy (user-reported).
  // Compositing helpers: a soft fill is declared as an alpha colour, but the
  // contrast has to be measured against the ground it actually lands on.
  const composite = (fgHex, alpha, bgHex) => {
    const bg = [1, 3, 5].map((i) => parseInt(bgHex.slice(i, i + 2), 16))
    const fg = [1, 3, 5].map((i) => parseInt(fgHex.slice(i, i + 2), 16))
    return `#${fg.map((v, i) => Math.round(v * alpha + bg[i] * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`
  }
  const softComposite = (raw, ground) => {
    const clean = raw.replace(/!important/g, '').trim()
    const m = /^rgba?\(([^)]*)\)$/.exec(clean)
    if (!m) return clean // solid fill
    const parts = m[1].split(/[\s,/%%]+/).filter(Boolean).map(Number)
    if (parts.length < 3 || parts.some(Number.isNaN)) return clean
    const alpha = parts[3] > 1 ? parts[3] / 100 : parts[3]
    const fg = `#${parts.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
    return composite(fg, alpha, ground)
  }
  {
    for (const id of ['green', 'blue', 'comfy', 'light']) {
      const tokens = palette[id]
      const surface = resolve(tokens, '--surface')
      const softRaw = tokens.get('--accent-soft')
      const ink = resolve(tokens, '--chip-ink')
      assert.ok(surface && softRaw && ink, `${id}: chip fill and ink tokens resolve`)
      const chipGround = softComposite(softRaw, surface)
      const ratio = contrast(ink, chipGround)
      assert.ok(ratio >= 4.5, `${id}: --chip-ink (${ink}) passes AA-normal on the --accent-soft fill over surface (${chipGround}) — ${ratio.toFixed(2)}:1`)
    }
  }

  // The status pairings (2026-11-30): a warning or success chip wears the soft
  // fill with the same-family deep ink. Arco's own pairs fail AA as well —
  // orange-6 on the neutral ground measured 2.06:1 — so the registry keeps the
  // level-1 solid fill with the level-8 ink (5.68:1). Both pairings are
  // asserted composited over the theme surface in all four themes.
  {
    for (const id of ['green', 'blue', 'comfy', 'light']) {
      const tokens = palette[id]
      const surface = resolve(tokens, '--surface')
      assert.ok(surface, `${id}: --surface resolves to a hex color`)
      for (const [softToken, inkToken] of [['--warn-soft', '--warn-ink'], ['--ok-soft', '--ok-ink']]) {
        const softRaw = tokens.get(softToken)
        const ink = resolve(tokens, inkToken)
        assert.ok(softRaw && ink, `${id}: ${softToken} and ${inkToken} resolve`)
        const ground = softComposite(softRaw, surface)
        const ratio = contrast(ink, ground)
        assert.ok(ratio >= 4.5, `${id}: ${inkToken} (${ink}) passes AA-normal on the ${softToken} fill over surface (${ground}) — ${ratio.toFixed(2)}:1`)
      }
    }
  }

  // The character primary preview is a fixed dark surface: its caption needs a
  // light ink in every theme, not the theme text color.
  const audit = readSource('src/workspace-audit.css')
  assert.ok(/\.character-primary-preview > button\s*\{[^}]*color:\s*var\(--preview-ink\)/.test(audit), 'the primary-preview button uses the dark-surface ink')
  assert.ok(/\.character-primary-preview > button strong\s*\{[^}]*color:\s*var\(--preview-ink\)/.test(audit), 'the primary-preview caption uses the dark-surface ink')
  assert.ok(/\.character-primary-preview > button svg\s*\{[^}]*color:\s*var\(--preview-accent\)/.test(audit), 'the primary-preview icon uses the preview accent')
  assert.ok(/\.character-primary-preview figcaption \.ui-button-ghost\s*\{[^}]*color:\s*var\(--preview-ink\)/.test(audit), 'the primary-preview actions use the dark-surface ink')
  assert.ok(/\.movie-media-list > p\s*\{[^}]*color:\s*var\(--muted\)/.test(audit), 'the movie media empty-state follows the theme ink')

  // The scratchpad is a normal workspace, not a D7 media surface: its glass
  // panels follow the theme, so the theme inks inside them keep reading.
  const scratchpad = readSource('src/scratchpad.css')
  assert.ok(/--scratch-panel:\s*var\(--scratch-glass/.test(scratchpad), 'the scratchpad panel uses the theme-derived glass token')
  assert.ok(/\.h3-prompt-editor > textarea\s*\{[^}]*background:\s*var\(--scratch-field/.test(scratchpad), 'the scratchpad writing field uses the theme-derived field token')
  assert.ok(/\.scratchpad-status\s*\{[^}]*background:\s*var\(--scratch-chip/.test(scratchpad), 'the scratchpad status chip uses the theme-derived chip token')
  const lightGlassRaw = palette.light.get('--scratch-glass') || ''
  assert.ok(/var\(--surface\)/.test(lightGlassRaw), `light: the scratchpad glass is derived from the theme surface (${lightGlassRaw})`)
  const lightText = resolve(palette.light, '--text')
  const lightSurface = resolve(palette.light, '--surface')
  const glassRatio = contrast(lightText, lightSurface)
  assert.ok(glassRatio >= 4.5, `light: the scratchpad glass panel carries the page text (${lightText}) on the paper (${lightSurface}) — ${glassRatio.toFixed(2)}:1`)

  // The live monitor follows the theme like every other surface (no D7).
  const cont = readSource('src/components/continue-workspace.css')
  assert.ok(/\.continue-live-monitor\{[^}]*color:\s*var\(--preview-ink/.test(cont), 'the live monitor uses the dark-surface ink')
  assert.ok(/\.continue-monitor-empty\{[^}]*color:\s*var\(--preview-ink/.test(cont), 'the live monitor empty state uses the dark-surface ink')
  assert.ok(/\.continue-live-monitor>header\{[^}]*background:\s*var\(--monitor-chrome/.test(cont), 'the live monitor header uses the theme-derived chrome token')
  assert.ok(/\.continue-live-monitor>header small\{[^}]*color:\s*var\(--monitor-accent/.test(cont), 'the live monitor kicker uses the monitor accent')
  const lightMonitor = resolve(palette.light, '--monitor-chrome')
  assert.ok(lightMonitor, 'light: --monitor-chrome is defined')
  const monitorRatio = contrast(resolve(palette.light, '--preview-ink'), lightMonitor)
  assert.ok(monitorRatio >= 4.5, `light: the live monitor chrome (${lightMonitor}) keeps a readable ink — ${monitorRatio.toFixed(2)}:1`)

  // The empty-state card inside a preview stage stays dark in every theme
  // (D7), so its own text needs the dark-surface ink.
  const workstation = readSource('src/styles/workstation.css')
  assert.ok(/\.empty-preview span \{[^}]*color:\s*var\(--preview-empty-ink/.test(workstation), 'the preview empty-state card uses the preview empty ink')
  assert.ok(!/\.empty-preview span,\n\.render-state span/.test(workstation), 'the preview empty-state card is not painted with the theme help colour')
  const lightEmptyInk = resolve(palette.light, '--preview-empty-ink')
  assert.ok(lightEmptyInk, 'light: --preview-empty-ink is defined')
  const emptyInkRatio = contrast(lightEmptyInk, resolve(palette.light, '--preview-empty-surface'))
  assert.ok(emptyInkRatio >= 4.5, `light: the preview empty-state card keeps a readable ink (${lightEmptyInk}) — ${emptyInkRatio.toFixed(2)}:1`)

  // The soft-danger button paints the danger hue over the theme surface; the
  // danger text has to read on that mix in every theme — this is the button
  // the requirement holder reported as invisible.
  const mixHex = (fg, bg, percent) => {
    const channel = (i) => Math.round(parseInt(fg.slice(1 + i, 3 + i), 16) * percent / 100 + parseInt(bg.slice(1 + i, 3 + i), 16) * (1 - percent / 100))
    return `#${[0, 2, 4].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`
  }
  for (const id of ['green', 'blue', 'comfy', 'light']) {
    const tokens = palette[id]
    const danger = resolve(tokens, '--danger')
    const surface = resolve(tokens, '--surface')
    assert.ok(danger && surface, `${id}: --danger and --surface resolve to hex colors`)
    const percent = Number(String(tokens.get('--danger-soft-mix') || '14%').replace('%', ''))
    const soft = mixHex(danger, surface, percent)
    const ratio = contrast(danger, soft)
    assert.ok(ratio >= 4.5, `${id}: the soft-danger button keeps the danger text readable (${danger} on ${soft}) — ${ratio.toFixed(2)}:1`)
  }

  // The empty-state card inside a preview stage stays dark in every theme (D7).
  const original = readSource('src/original-theme.css')
  assert.ok(/\.empty-preview[^{]*\{[^}]*background:var\(--preview-empty-surface/.test(original), 'the preview empty-state card uses the preview empty surface token')
}

// ---- Music 3 keeps its writing-desk layout inside the studio shell ----
// The studio shell's generator rule ("compact authoring inspector left, broad
// output monitor right", align-items: stretch) was written for ACE-Step and
// Z-Image. Music 3's DOM reuses .workspace-grid.ace-workspace-grid with the
// editor first and the player second, so that rule flipped its columns and,
// through align-items: stretch, stretched every control in the player to the
// height of the whole page (measured: duration pills 129px, secondary buttons
// 463px, the generate button 3.7 screens below the fold).
{
  const studioSystem = readSource('src/studio-system.css')
  assert.ok(
    !/\.workspace-grid\.ace-workspace-grid/.test(studioSystem),
    'the studio-shell generator rule does not grab the Music 3 grid (it is scoped to real generator layouts)',
  )
  const features = readSource('src/styles/feature-workspaces.css')
  // The Music 3 player keeps its own rhythm: its rows are packed at the top,
  // not stretched by whatever column the shell thinks it has.
  assert.ok(
    /\.music3-player \{[^}]*align-content:\s*start/.test(features),
    'the Music 3 player packs its rows at the top instead of stretching them',
  )
  // The listening panel is sticky, and it is taller than the content area
  // (measured ~950px of rows against ~858px of viewport). A sticky panel
  // taller than its viewport can never show its own tail — the generate
  // button was unreachable while pinned. It scrolls within itself instead.
  assert.ok(
    /\.music3-player \{[^}]*max-height:\s*calc\(100dvh/.test(features),
    'the pinned Music 3 player clamps to the viewport and scrolls inside itself',
  )
  assert.ok(
    /\.music3-player \{[^}]*overscroll-behavior:\s*contain/.test(features),
    'the Music 3 player does not trap the page wheel at its scroll ends',
  )
  const polish = readSource('src/studio-polish.css')
  // The album art is a tile in a listening panel, not a poster: at 330px it
  // cost 490px of the panel's height and pushed the transport off the fold.
  const artWidth = polish.match(/\.music3-page \.music3-art \{ width: min\(100%, (\d+)px\)/)?.[1]
  assert.ok(artWidth && Number(artWidth) <= 220, `the Music 3 album art stays a tile (measured ${artWidth}px, cap 220px)`)
}

// ---- The studio shell's compacted generate bar keeps its full-bleed inset ----
// The studio shell compacts .zimage-composer padding to 14px while the generate
// bar keeps visual-system.css's -22px full-bleed margin. Its sticky rule zeroed
// the bar's inline padding, so the primary button sat flush with the panel edge
// and 8px of it was clipped by the composer's overflow: hidden (measured at
// 1913x1118: button right edge 653px against a 645px clip edge).
{
  const studioSystem = readSource('src/studio-system.css')
  const rule = studioSystem.match(/\.studio-shell-active \.zimage-generate-bar \{[^}]*\}/)?.[0]
  assert.ok(rule, 'the studio shell restyles the generator generate bar')
  assert.ok(
    /margin-inline:\s*-14px/.test(rule),
    'the studio-shell generate bar bleed matches the compacted 14px composer padding',
  )
  assert.ok(
    /padding:\s*10px 14px 0/.test(rule),
    'the studio-shell generate bar insets its actions by the composer padding instead of clipping them',
  )
}

// ---- Effective layer, not just presence (2026-11-30 round-2 audit) ----
// The old sweep proved that a registered shape exists somewhere; it never
// proved which layer wins. These pins check the layer that actually paints.
{
  const files = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                 ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                 ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                 'src/components/ui/ui.css']
  // ① The sidebar row is declared exactly once, in the layer that wins.
  const nav = readSource('src/styles/navigation.css')
  assert.ok(/\.app-shell \.sidebar \.nav-button \{[^}]*min-height: 40px !important/.test(nav), 'the sidebar row is Arco\'s vertical menu item (40px)')
  assert.ok(/\.app-shell \.sidebar \.nav-button \{[^}]*border-radius: 2px !important/.test(nav), 'the sidebar row rides radius-small (2px)')
  for (const file of files) {
    if (file === 'src/styles/navigation.css') continue
    const css = readSource(file)
    const stray = [...css.matchAll(/[^{}]*nav-button[^{}]*\{([^}]*)\}/g)]
      .filter(m => /(?:min-)?height\s*:/.test(m[1]))
      .map(m => m[0].split('{')[0].trim().slice(0, 70))
    assert.deepEqual(stray, [], `${file} declares no nav-button height of its own (navigation.css owns the sidebar row)`)
  }
  // ② The active tab is transparent: no layer may paint it.
  for (const file of files) {
    const css = readSource(file)
    const painted = [...css.matchAll(/[^{}]*ui-tabs-trigger[^{}]*\{([^}]*)\}/g)]
      .filter(m => /background(?:-color)?\s*:\s*(?!transparent|inherit|none)/.test(m[1]))
      .map(m => m[0].split('{')[0].trim().slice(0, 70))
    assert.deepEqual(painted, [], `${file} paints no background on the tab trigger (the active tab is transparent, Arco)`)
  }
  // ③ The winning layer pins the radius for the whole button family.
  const orig = readSource('src/original-theme.css')
  assert.ok(/\.app-shell \.secondary-button, \.app-shell \.danger-button, \.app-shell \.icon-button,[^}]*\{[^}]*border-radius:2px !important/.test(orig), 'the !important layer pins the secondary/danger/icon radius at 2px')
  assert.ok(!/\.app-shell :is\(\.secondary-button, \.danger-button, \.primary-button\)[^}]*\{[^}]*border-radius:\s*0px/.test(orig), 'the winning layer has no 0px control radius left')
}

// ---- LTX 2.5 creation screen: the Arco audit of the reported defects (2026-11-30) ----
// The requirement holder sent three screenshots of the LTX 2.5 workspace in the
// light theme and asked whether the layout, the components and the buttons
// follow the registered spec. Every rule below closes a defect that was
// measured on the running app through the CDP computed styles; the
// before/after numbers live in docs/design-system.md.
{
  const base = readSource('src/styles.css')
  // ① The UA stylesheet is a layer of its own. <strong> defaults to `bolder`
  //    (900 inside a 600 parent) and <small> to `smaller` (10px inside a 14px
  //    parent): both break the registered weight ladder {400,500,600} and the
  //    12px type floor, and no declaration-scanning guard could ever see them.
  assert.ok(/strong,\s*b\s*\{[^}]*font-weight:\s*600/.test(base), 'the base layer pins <strong>/<b> at 600 (Arco has no 700)')
  assert.ok(/(^|[;{}\n])\s*small\s*\{[^}]*font-size:\s*12px/.test(base), 'the base layer pins <small> at the 12px type floor')

  // ② The radius guard scanned px literals only, so `border-radius: var(--radius)`
  //    — an alias that resolves to the 8px stop — rode through unchecked. That
  //    blind spot is closed by the global Arco radius-role law further down
  //    (rule ① there): no radius may resolve to 8px in ANY form, and the
  //    `--radius` alias must stay deleted. The video subsystem used to keep its
  //    own 8px panel language as a registered deviation; the 2026-12-02 global
  //    unification retired it (Arco uses the large stop on zero components).
  // ③ The status chips painted the saturated warning hue on a neutral ground
  //    (measured 2.06:1). The registry's pairing rule keeps the level-1 solid
  //    fill with the same-family deep ink (measured 5.68:1) — the winning
  //    layer has to say so, in both states.
  const system = readSource('src/studio-system.css')
  assert.ok(/\.studio-shell-active \.heading-state span \{[^}]*background:\s*var\(--warn-soft\)[^}]*color:\s*var\(--warn-ink\)/.test(system), 'the status chip wears the soft warning fill with the deep warning ink')
  assert.ok(/\.studio-shell-active \.heading-state span\.ok \{[^}]*background:\s*var\(--ok-soft\)[^}]*color:\s*var\(--ok-ink\)/.test(system), 'the ok status chip wears the soft success fill with the deep success ink')

  // ④ The render-health card is an Arco Alert: a 2px radius, a transparent
  //    border and a status fill — not a hardcoded yellow box.
  const workstation = readSource('src/styles/workstation.css')
  assert.ok(/\.render-health \{[^}]*border:\s*1px solid transparent[^}]*border-radius:\s*2px[^}]*background:\s*var\(--accent-soft\)/.test(workstation), 'the render-health card is an Arco Alert (transparent border, radius 2px)')
  assert.ok(/\.render-health\.warning \{[^}]*background:\s*var\(--warn-soft\)[^}]*color:\s*var\(--warn-ink\)/.test(workstation), 'the warning render-health card wears the soft warning fill')
  assert.ok(/\.render-health summary \{[^}]*color:\s*var\(--warn-ink\)/.test(workstation), 'the render-health summary keeps the deep warning ink')

  // ⑤ The effective layer paints from the theme tokens. The sticky generate
  //    bar and the media drop veil used to carry a hardcoded studio navy and
  //    a charcoal veil that the light theme inherited (measured
  //    rgba(0,26,77,.96) on a white page).
  const visual = readSource('src/styles/visual-system.css')
  assert.ok(/\.composer-panel > \.generate-bar,[^{}]*\{[^}]*background:\s*var\(--surface\)/.test(visual), 'the sticky generate bar wears the theme surface')
  const creation = readSource('src/styles/creation-workspaces.css')
  assert.ok(/\.media-drop::after \{[^}]*var\(--surface\)/.test(creation), 'the media drop veil is derived from the theme surface')
  // The creation-workspace layer paints from theme tokens, never from the
  // legacy studio navy/charcoal literals.
  const hardcoded = [...workstation.matchAll(/rgb\(\s*0 26 77[^)]*\)|rgb\(\s*23 23 26[^)]*\)|rgb\(\s*6 97 108[^)]*\)/g)].map((m) => m[0])
  assert.deepEqual(hardcoded, [], `the workstation layer paints from theme tokens, never from the legacy navy/charcoal: ${hardcoded.join(', ')}`)

  // ⑥ The mode switch is an option group, not a menu row: the picked option
  //    wears the soft accent fill with the primary ink (Arco Radio-button
  //    checked). The winning layer is the one that decides.
  const original = readSource('src/original-theme.css')
  assert.ok(/\.app-shell \.mode-tabs button\.active, \.app-shell \.mode-tabs button\.selected \{[^}]*background:\s*var\(--accent-soft\)\s*!important[^}]*color:\s*var\(--accent\)\s*!important/.test(original), 'the winning layer paints the picked mode with the soft accent fill and the primary ink')
  assert.ok(/\.mode-tabs \{[^}]*border-radius:\s*2px/.test(workstation), 'the mode switch is a segmented control (radius 2px)')
  assert.ok(/\.mode-tabs button\.selected \{[^}]*background:\s*var\(--accent-soft\)[^}]*color:\s*var\(--accent\)/.test(workstation), 'the mode switch selection wears the soft accent fill')

  // ⑦ The preview strip states one thing: the label is the title (600) and
  //    the sub-line is the hint (400). The roles were inverted before.
  assert.ok(/\.ltx-workspace \.panel-heading > div > span,[\s\S]{0,120}?\{[^}]*color:\s*var\(--text\)[^}]*font-size:\s*12px[^}]*font-weight:\s*600/.test(workstation), 'the preview strip label is the 12px/600 title')
  assert.ok(/\.ltx-workspace \.panel-heading > div > strong,[\s\S]{0,120}?\{[^}]*color:\s*var\(--muted\)[^}]*font-size:\s*12px[^}]*font-weight:\s*400/.test(workstation), 'the preview strip sub-line is the 12px/400 hint')

  // ⑧ A select is a control: it rides the 36px row and the 400 weight, and
  //    it must not be stretched by the grid it sits in.
  assert.ok(/#ltx-preset \{[^}]*min-height:\s*36px[^}]*font-weight:\s*400/.test(workstation), 'the render-preset select rides the 36px control row at the 400 weight')
}

// 角色登记表：选择器 → 期望圆角（面板 0 / 控件 2）
const RADIUS_ROLE = {
  '.ai-prompt-box': '0px',
  '.character-source-rows>div': '0px',
  '.character-workspace-v2 .character-empty-copy': '0px',
  '.character-workspace-v2 .character-inspector-advanced': '0px',
  '.character-workspace-v2 .character-inspector-intro': '0px',
  '.character-workspace-v2 .character-reference-list > p': '0px',
  '.character-workspace-v2 .character-reference-list-items article': '0px',
  '.clip-master-export-plan div': '0px',
  '.clip-master-picker-empty': '0px',
  '.clip-master-saved-files > div': '0px',
  '.comfy-activity-console': '0px',
  '.continue-handoff': '0px',
  '.continue-output-name': '0px',
  '.continue-render-source': '0px',
  '.continue-replacements>div': '0px',
  '.continuity-switches': '0px',
  '.intent-library article': '0px',
  '.library-rife': '0px',
  '.minimax-workspace .automatic-reference-summary': '0px',
  '.minimax-workspace .preview-panel': '0px',
  '.minimax-workspace .scene-reference-body>details[open]>.scene-attribute-grid': '0px',
  '.movie-copilot': '0px',
  '.movie-desktop .movie-editor-projectbar': '0px',
  '.movie-desktop .movie-timeline': '0px',
  '.movie-editor .movie-program-viewport': '0px',
  '.movie-editor-bottom-bar': '0px',
  '.movie-editor-standalone .movie-editor-projectbar, .movie-editor-standalone .movie-editor-workspace, .movie-editor-standalone .movie-timeline': '0px',
  '.movie-inspector-fields section': '0px',
  '.movie-project-bar': '0px',
  '.movie-revision-diff': '0px',
  '.movie-stage': '0px',
  '.movie-summary-strip': '0px',
  '.production-run-settings': '0px',
  '.reference-empty': '0px',
  '.reference-source-panel': '0px',
  '.render-preset-manager article': '0px',
  '.scene-analysis-review': '0px',
  '.scene-context-card': '0px',
  '.selection-attribute-grid': '0px',
  '.smart-insert-menu': '0px',
  '.sol-runtime-panel': '0px',
  '.studio-shell-active .movie-media-list > p': '0px',
  '.studio-shell-active :is(.character-setup-panel, .character-master-card, .character-reference-set)': '0px',
  '.video-asset-rail, .video-inspector': '0px',
  '.video-generate-bar': '0px',
  '.video-keyframe-strip': '0px',
  '.video-preview-canvas': '0px',
  '.video-prompt-panel, .video-input-strip, .video-preview-stage': '0px',
  '.wardrobe-accessory-empty': '0px',
  '.add-reference': '2px',
  '.asset-library-rail .asset-library-search': '2px',
  '.bookmark-seek': '2px',
  '.canonical-lock-grid label,.canonical-review-check': '2px',
  '.character-detail-image-remove': '2px',
  '.character-reference-choices label': '2px',
  '.character-wardrobe-picker label': '2px',
  '.character-workspace-v2 .character-favorite': '2px',
  '.character-workspace-v2 .character-reference-list-remove': '2px',
  '.character-workspace-v2 .character-search': '2px',
  '.clip-master-confirmation': '2px',
  '.clip-master-error': '2px',
  '.clip-selection-heading output': '2px',
  '.continue-source-banner-icon': '2px',
  '.continue-source-picker-error': '2px',
  '.h3-inline-completion': '2px',
  '.minimax-workspace .preview-availability': '2px',
  '.minimax-workspace .reference-fit-toggle': '2px',
  '.minimax-workspace .scene-reference-body>details[open]>label': '2px',
  '.mobile-reference-add': '2px',
  '.mobile-reference-choice label': '2px',
  '.movie-editor-standalone .movie-media-list > button > svg': '2px',
  '.movie-media-add': '2px',
  '.movie-media-remove': '2px',
  '.opening-frame-builder fieldset label': '2px',
  '.production-run-settings > .production-setting-toggle': '2px',
  '.project-feedback': '2px',
  '.prompt-health': '2px',
  '.range-line output': '2px',
  '.ref2va-intent-icon': '2px',
  '.reference-limit-warning': '2px',
  '.reference-media-strip figcaption > b': '2px',
  '.scene-context-stats>div': '2px',
  '.scene-index': '2px',
  '.scene-reference-image b': '2px',
  '.scene-review-link': '2px',
  '.scene-status': '2px',
  '.smart-insert-results .favorite': '2px',
  '.status-bar .gpu-meter': '2px',
  '.status-bar .sol-toggle': '2px',
  '.status-bar .working-seed': '2px',
  '.status-bar-continue-upscale': '2px',
  '.status-bar-sampler .sampler-countdown': '2px',
  '.studio-shell-active .library-media-duration': '2px',
  '.studio-shell-active .zimage-mode-picker label': '2px',
  '.titlebar-action': '2px',
  '.titlebar-mobile-menu': '2px',
  '.titlebar-render-anyway': '2px',
  '.ui-tooltip-content': '2px',
  '.video-compare-audio': '2px',
  '.video-compare-restart': '2px',
  '.video-preview-health': '2px',
  '.video-prompt-command-sidebar > header em': '2px',
  '.workspace-navigator-results .navigator-result-engine': '2px',
  '.workspace-navigator-results .navigator-result-icon': '2px',
  '.workspace-navigator-search': '2px',
}

// ---- Arco 圆角角色律（2026-12-02 全局统一） ----
// Arco 官方编译产物的真值（实测）：--border-radius-none 0 / small 2px /
// medium 4px / large 8px / circle 50%；.arco-card = none(0)；
// .arco-modal / .arco-dropdown-menu / .arco-select-popup / .arco-cascader-popup
// = medium(4)；.arco-tooltip-content / .arco-message / .arco-alert = small(2)；
// .arco-btn / .arco-input / .arco-select / .arco-tag = small(2)；
// large(8px) 零组件使用——它只是刻度表里的一档，不是任何组件的形状。
// 于是圆角按「角色」分配，而不是按「哪一层最后写」分配：
//   页面容器/卡片/舞台/条/行 → 0px（Arco Card = radius-none）
//   浮层 modal/dialog/dropdown/select-popup/notification → 4px（Arco radius-medium）
//   控件与徽标 button/input/select/toggle/tab/chip/badge/tag/kbd/tooltip/alert → 2px（Arco radius-small）
//   媒体磁贴/缩略图/媒体落点 → 4px（产品档）；圆与胶囊 → 50% / 999px
// 窄屏铺满的弹层回到直角（Arco Drawer 全屏无圆角），这是唯一允许的例外。
{
  const RADIUS_TOKEN = {
    '--oy-radius': '2px', '--oy-radius-xs': '2px', '--oy-radius-sm': '4px',
    '--oy-radius-lg': '8px', '--oy-radius-full': '999px',
  }
  const radiusOf = (raw) => {
    const v = raw.replace(/!important/g, '').trim()
    const m = v.match(/var\(\s*(--[\w-]+)\s*\)/)
    const resolved = m ? (RADIUS_TOKEN[m[1]] ?? v) : v
    return resolved === '0' ? '0px' : resolved
  }
  // 窄屏铺满变体：铺满整屏的弹层回到直角；基态用 min()/calc() 限宽，不算铺满。
  const fullscreenVariant = (body) =>
    /(?:width|height|min-height|max-height):\s*(?:100%|none)|100dvh|100vh/.test(body) && !/width:\s*min\(/.test(body)
  const OVERLAY_SEL = /\b(modal|dialog|popup|popover|dropdown|menu-panel|context-menu|launcher)\b/i
  const containerLevel = (sel) => !/[>+~]/.test(sel) && !/\s/.test(sel.trim())
  // 这些名字带 modal/dialog 但不是浮层容器本身（浮层内部件 / 非浮层控件）
  const OVERLAY_EXCEPT = ['.tips-modal-icon', '.dialogue-character-preview', '.no-dialogue-toggle']

  const cssFiles = [...fs.readdirSync('src').filter((f) => f.endsWith('.css')).map((f) => `src/${f}`),
                    ...fs.readdirSync('src/styles').filter((f) => f.endsWith('.css')).map((f) => `src/styles/${f}`),
                    ...fs.readdirSync('src/components').filter((f) => f.endsWith('.css')).map((f) => `src/components/${f}`),
                    'src/components/ui/ui.css']

  // ① 8px 是刻度表里没有任何组件使用的一档：任何形式都不得再出现。
  const eightPx = []
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/border-radius:\s*([^;{}]+)/g)) {
      if (radiusOf(m[1]) === '8px') eightPx.push(`${file}: ${m[1].trim()}`)
    }
  }
  assert.deepEqual(eightPx, [], `no radius resolves to the unused Arco large stop (8px): ${eightPx.join(' | ')}`)
  // 逃逸口别名已退役：--radius 曾指向 8px，调用点迁完后必须连定义一起删。
  const tokensCss = readSource('src/styles/tokens.css')
  assert.ok(!/^\s*--radius\s*:/m.test(tokensCss), 'the legacy --radius alias (8px escape hatch) stays deleted')

  // ② 浮层族恒 4px（Arco radius-medium）：容器级浮层不得回落到直角。
  const overlayBad = []
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1].trim()
      if (sel.startsWith('@') || sel.includes('/*')) continue
      for (const part of sel.split(',').map((x) => x.trim())) {
        if (!containerLevel(part) || !OVERLAY_SEL.test(part)) continue
        if (OVERLAY_EXCEPT.some((x) => part.includes(x))) continue
        for (const rm of m[2].matchAll(/border-radius:\s*([^;{}]+)/g)) {
          const value = radiusOf(rm[1])
          if (value === '4px') continue
          if (value === '0px' && fullscreenVariant(m[2])) continue
          overlayBad.push(`${file}: ${part} -> ${rm[1].trim()}`)
        }
      }
    }
  }
  assert.deepEqual(overlayBad, [], `floating layers ride the Arco medium radius (4px): ${overlayBad.join(' | ')}`)

  // ③ 角色登记表：面板 0px / 控件 2px。登记的选择器不得改档。
  const roleBad = []
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1].trim().replace(/\s+/g, ' ')
      if (sel.startsWith('@') || sel.includes('/*')) continue
      const expected = RADIUS_ROLE[sel]
      if (!expected) continue
      for (const rm of m[2].matchAll(/border-radius:\s*([^;{}]+)/g)) {
        const value = radiusOf(rm[1])
        if (value === expected) continue
        if (value === '0px' && fullscreenVariant(m[2])) continue
        roleBad.push(`${file}: ${sel} -> ${rm[1].trim()} (期望 ${expected})`)
      }
    }
  }
  assert.deepEqual(roleBad, [], `the registered radius roles hold: ${roleBad.join(' | ')}`)

  // ④ 磁贴族恒 4px：媒体磁贴与内容磁贴不得降档；磁贴内部的图标/文字行不算磁贴本体。
  const INLINE_SUBJECT = /^(?:svg|span|i|b|em|small|strong|code)$/i
  const tileBad = []
  for (const file of cssFiles) {
    const css = readSource(file)
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1].trim()
      if (sel.startsWith('@') || sel.includes('/*')) continue
      if (!TILE_WHITELIST.some((sig) => sel.includes(sig))) continue
      const subject = sel.split(',').pop().trim().split(/[\s>+~]+/).pop() || ''
      if (INLINE_SUBJECT.test(subject)) continue
      for (const rm of m[2].matchAll(/border-radius:\s*([^;{}]+)/g)) {
        if (radiusOf(rm[1]) !== '4px') tileBad.push(`${file}: ${sel} -> ${rm[1].trim()}`)
      }
    }
  }
  assert.deepEqual(tileBad, [], `the tile family stays on the 4px product scale: ${tileBad.join(' | ')}`)
}

// ---- Status consolidation (2026-12-03: 侧栏状态卡退役，顶栏 chip 是唯一状态点) ----
{
  const cssFiles = [...fs.readdirSync('src').filter(f => f.endsWith('.css')).map(f => `src/${f}`),
                    ...fs.readdirSync('src/styles').filter(f => f.endsWith('.css')).map(f => `src/styles/${f}`),
                    ...fs.readdirSync('src/components').filter(f => f.endsWith('.css')).map(f => `src/components/${f}`),
                    'src/components/ui/ui.css']
  const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')
  // ① 侧栏不再承载状态卡：WorkspaceSidebar 只留导航与设置按钮（状态归顶栏 chip）。
  const sidebar = readSource('src/components/WorkspaceSidebar.tsx')
  assert.ok(!/sidebar-status-current|sidebar-status-dot|model-health|HardDrive/.test(sidebar), 'WorkspaceSidebar must not resurrect the retired status cards (they live in the titlebar chip now)')
  const iface = sidebar.match(/interface WorkspaceSidebarProps \{([^}]*)\}/)?.[1] ?? ''
  assert.ok(!/connected|modelReady|modelCount|workspaceName|projectName/.test(iface), 'sidebar props stay navigation-only — status moved to the titlebar chip')
  // ② 任何 CSS 层不得再给退役类着样式（无引用即死类，出现选择器就是静默复活）。
  const resurrect = cssFiles.filter(file => /\.model-health\b|\.sidebar-status-current|\.sidebar-status-dot/.test(stripComments(readSource(file))))
  assert.deepEqual(resurrect, [], `retired sidebar status classes must not come back in CSS: ${resurrect.join(' | ')}`)
  // ③ chip 是唯一引擎状态点：任何断点不得整颗隐藏（旧 ≤950px display:none 随卡片一起退役）。
  const system = stripComments(readSource('src/studio-system.css'))
  assert.ok(!/video-pipeline-state[^{}]*\{[^}]*display:\s*none/.test(system), 'the pipeline-state chip is the single status point — it must never be display:none (old ≤950px rule is retired)')
  // ④ 计数段先于 chip 降级：≤1180px 收起计数、保住连接词。
  const video = readSource('src/video-workspace.css')
  assert.ok(/@media \(max-width: 1180px\)\s*\{[^@]*?\.video-pipeline-state-count\s*\{\s*display:\s*none/.test(video), 'the chip count segment hides at ≤1180px so the connection word survives narrow widths')
  // ⑤ 计数段只在线且栈齐/已连接时随行（离线与「配置模型」行动优先，不带计数）。
  const app = readSource('src/App.tsx')
  assert.ok(/connected && modelReady !== false && modelCount !== undefined && <span className="video-pipeline-state-count">/.test(app), 'the count segment renders only in the connected+ready states (offline/配置模型 stay action-first)')
}


