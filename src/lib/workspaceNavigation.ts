import type { View } from '../types'
import {
  workspaceCatalog,
  workspaceGroupLabel,
  workspaceSubgroupLabel,
  type MusicEngine,
  type WorkspaceEntry,
  type WorkspaceGroupId,
  type WorkspaceSubgroupId,
} from './workspaceCatalog'

export type { MusicEngine, WorkspaceEntry, WorkspaceGroupId, WorkspaceSubgroupId }
export { workspaceCatalog, workspaceGroups, workspaceGroupLabel, workspaceSubgroupLabel } from './workspaceCatalog'

export type WorkspaceDestination = WorkspaceEntry

export const workspaceDestinations: WorkspaceDestination[] = workspaceCatalog

export function workspaceLabel(view: View, engine: MusicEngine = 'acestep'): string {
  return workspaceDestinations.find(item => item.view === view && (!item.engine || item.engine === engine))?.label ?? view
}

/**
 * Keeps a Chinese sentence from touching a Latin name: 「在 Z-Image 中……」 rather
 * than 「在Z-Image中……」 (docs/locale/glossary.md: 中英混排要留一个空格).
 */
export function workspaceNameIn(name: string): string {
  const lead = /[A-Za-z0-9]/.test(name) ? ' ' : ''
  const tail = /[A-Za-z0-9]$/.test(name) ? ' ' : ''
  return `${lead}${name}${tail}`
}

/** Everything a search can match: the name, what it does, the words people try, and where it sits. */
function searchText(item: WorkspaceDestination): string {
  return `${item.label} ${item.description} ${item.aliases.join(' ')} ${workspaceGroupLabel(item.group)} ${workspaceSubgroupLabel(item.subgroup)}`.toLowerCase()
}

export function findWorkspaces(query: string): WorkspaceDestination[] {
  const normalized = query.toLowerCase().trim().replace(/\s+/g, ' ')
  const terms = normalized.split(' ').filter(Boolean)
  const rank = (item: WorkspaceDestination) => {
    const label = item.label.toLowerCase()
    if (label === normalized) return 0
    if (label.startsWith(normalized)) return 1
    const aliases = item.aliases.map(alias => alias.toLowerCase())
    if (aliases.includes(normalized)) return 2
    if (aliases.some(alias => alias.startsWith(normalized))) return 3
    if (terms.every(term => searchText(item).includes(term))) return 4
    return 5
  }
  return workspaceDestinations
    .filter(item => !terms.length || terms.every(term => searchText(item).includes(term)))
    .sort((a, b) => rank(a) - rank(b))
}

export type WorkspaceProjectScope = 'create' | 'ltx25' | 'ltxripple' | 'zimage' | 'h3image' | 'music' | 'music3'
export function workspaceProjectScope(view: View, engine: MusicEngine = 'acestep'): WorkspaceProjectScope | null {
  if (view === 'music') return engine === 'music3' ? 'music3' : 'music'
  return view === 'create' || view === 'ltx25' || view === 'ltxripple' || view === 'zimage' || view === 'h3image' ? view : null
}
export function workspaceProjectLabel(scope: WorkspaceProjectScope): string {
  return scope === 'music3' ? workspaceLabel('music', 'music3') : workspaceLabel(scope, 'acestep')
}
export function workspaceStorageKey(scope: Exclude<WorkspaceProjectScope, 'create'>): string {
  return { ltx25: 'ltx25.workspace', ltxripple: 'ltx-ripple.workspace.v1', zimage: 'minimax.zimage-workspace', h3image: 'minimax.h3image-workspace', music: 'acestep.workspace', music3: 'minimax.music3-workspace' }[scope]
}
