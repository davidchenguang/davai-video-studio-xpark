import type { ClipItem } from '../types'

// 应用自己生成的片段名保持英文存储（`ClipItem.name` 会进 localStorage），显示层走这张映射表。
export const clipDisplayNames: Record<string, string> = { 'Clip Master sequence': '片段工坊序列' }

export const clipName = (clip: ClipItem) => clipDisplayNames[clip.name] ?? clip.name

/**
 * Media-bin filter: the media-type condition always applies, and the search
 * text narrows it by either the stored name or its display name. A blank
 * query (after trimming) keeps every clip of the selected type.
 */
export function filterMediaClips(media: ClipItem[], kind: string, query: string): ClipItem[] {
  const needle = query.trim().toLowerCase()
  return media.filter((clip) => {
    if (kind !== 'all' && (clip.mediaKind ?? 'video') !== kind) return false
    if (!needle) return true
    return clip.name.toLowerCase().includes(needle) || clipName(clip).toLowerCase().includes(needle)
  })
}
