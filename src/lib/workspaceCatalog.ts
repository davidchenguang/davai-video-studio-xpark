import type { View } from '../types'

export type MusicEngine = 'acestep' | 'music3'

/** Icon keys — resolved to Lucide components in `src/components/workspaceIcons.ts`. */
export type WorkspaceIconName =
  | 'draft' | 'video' | 'continue' | 'ltx' | 'ripple' | 'image-h3' | 'image' | 'edit'
  | 'music' | 'music-3' | 'prep' | 'character' | 'hair' | 'wardrobe' | 'accessory'
  | 'location' | 'queue' | 'library' | 'clip' | 'movie' | 'settings'

export type WorkspaceGroupId = 'create' | 'assets' | 'works' | 'settings'
export type WorkspaceSubgroupId = 'prepare' | 'video' | 'image' | 'music' | 'asset' | 'output'

export type WorkspaceEntry = {
  /** Stable identity. Never reused, so it is safe as a React key. */
  id: string
  view: View
  /** Only the two music workspaces fork by engine; every other view is single. */
  engine?: MusicEngine
  /** The one name this workspace is called everywhere in the product. */
  label: string
  /**
   * Engine shown as secondary information. Only set when the label does not
   * already name the engine — the sidebar, the finder and the top bar all use
   * it as a quiet hint, never as the grouping key.
   */
  engineLabel?: string
  /** One sentence, written for the person choosing the workspace. */
  description: string
  /** Extra search terms. Search-only — never rendered. */
  aliases: string[]
  group: WorkspaceGroupId
  subgroup: WorkspaceSubgroupId
  /** Per-asset active tint, keyed by the asset family. */
  tone?: string
  icon: WorkspaceIconName
}

export type WorkspaceSubgroup = { id: WorkspaceSubgroupId; label: string; items: WorkspaceEntry[] }
export type WorkspaceGroup = { id: WorkspaceGroupId; label: string; subgroups: WorkspaceSubgroup[] }

/**
 * The single source of truth for every workspace in the product.
 *
 * The sidebar, the Ctrl+K finder, the search index and the top-bar label all
 * read from this list, so a workspace is named, grouped and described exactly
 * once. Order is the order the sidebar shows.
 */
export const workspaceCatalog: WorkspaceEntry[] = [
  {
    id: 'scratchpad', view: 'scratchpad', label: '草稿本', icon: 'draft',
    description: '在正式生成前规划场景、打磨提示词。',
    aliases: ['提示词', '草稿'], group: 'create', subgroup: 'prepare',
  },
  {
    id: 'create', view: 'create', label: 'H3 视频', icon: 'video',
    description: '用文字、图片或参考图生成视频，支持 T2V、I2V、Ref2VA。',
    aliases: ['文生视频', '图生视频', '参考图视频'], group: 'create', subgroup: 'video',
  },
  {
    id: 'continue', view: 'continue', label: '续接视频', icon: 'continue', engineLabel: 'H3',
    description: '在已有视频之后续写下一个场景或节拍。',
    aliases: ['续写', '节拍'], group: 'create', subgroup: 'video',
  },
  {
    id: 'ltx25', view: 'ltx25', label: 'LTX 2.5', icon: 'ltx',
    description: '用原生 LTX 视频与音频让文字或首帧动起来。',
    aliases: ['原生视频', '首帧动画'], group: 'create', subgroup: 'video',
  },
  {
    id: 'ltxripple', view: 'ltxripple', label: 'LTX Ripple', icon: 'ripple',
    description: '首帧到全帧：把对首帧的编辑沿源视频传递到每一帧。',
    aliases: ['Ripple', '首帧传播'], group: 'create', subgroup: 'video',
  },
  {
    id: 'h3image', view: 'h3image', label: 'H3 图片', icon: 'image-h3',
    description: '使用 MiniMax H3-Image（推荐）或同引擎其他模型生成静态图片，中文排版精准，可直接发往 H3 与 LTX 视频。',
    aliases: ['H3-Image', '中文排版'], group: 'create', subgroup: 'image',
  },
  {
    id: 'zimage', view: 'zimage', label: 'Z-Image', icon: 'image',
    description: '使用 Z-Image 生成静态图片；原版 40 步细节与 CFG 精调在这里，快速出图可用 H3 图片页。',
    aliases: ['生成图片', '静帧'], group: 'create', subgroup: 'image',
  },
  {
    id: 'photoedit', view: 'photoedit', label: '图片编辑', icon: 'edit', engineLabel: 'FireRed',
    description: '用一句文字指令编辑图片，并发往 Ripple。',
    aliases: ['图片编辑指令', 'FireRed'], group: 'create', subgroup: 'image',
  },
  {
    id: 'music-acestep', view: 'music', engine: 'acestep', label: 'ACE-Step', icon: 'music',
    description: '根据歌词与风格创作音乐和人声。',
    aliases: ['音乐', '歌曲创作'], group: 'create', subgroup: 'music',
  },
  {
    id: 'music-music3', view: 'music', engine: 'music3', label: 'Music 3', icon: 'music-3',
    description: '使用 MiniMax Music 3 生成歌曲。',
    aliases: ['音乐', '歌曲'], group: 'create', subgroup: 'music',
  },
  {
    id: 'characters', view: 'characters', label: '角色', icon: 'character', tone: 'character',
    description: '建立可复用的角色形象与参考图组。',
    aliases: ['角色形象', '人物'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'hair', view: 'hair', label: '发型', icon: 'hair',
    description: '为角色创建可复用的发型。',
    aliases: ['发型参考'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'wardrobes', view: 'wardrobes', label: '服装', icon: 'wardrobe', tone: 'wardrobe',
    description: '准备服装与穿搭参考。',
    aliases: ['服装参考', '穿搭'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'accessories', view: 'accessories', label: '配饰', icon: 'accessory',
    description: '准备道具与配饰。',
    aliases: ['道具', '配饰参考'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'locations', view: 'locations', label: '地点', icon: 'location', tone: 'location',
    description: '建立可复用的场景与环境参考。',
    aliases: ['场景', '环境参考'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'referenceprep', view: 'referenceprep', label: '参考图准备', icon: 'prep', engineLabel: 'BiRefNet',
    description: '为参考图裁剪画面、移除背景。',
    aliases: ['抠图', '去背景'], group: 'assets', subgroup: 'asset',
  },
  {
    id: 'queue', view: 'queue', label: '队列', icon: 'queue',
    description: '跟踪生成进度、停止任务、查看错误。',
    aliases: ['任务', '进度'], group: 'works', subgroup: 'output',
  },
  {
    id: 'library', view: 'library', label: '媒体库', icon: 'library',
    description: '回看完成的视频与图片，收藏帧画面。',
    aliases: ['成片', '回看'], group: 'works', subgroup: 'output',
  },
  {
    id: 'clipmaster', view: 'clipmaster', label: '片段工坊', icon: 'clip',
    description: '修剪、检查、精修单个片段。',
    aliases: ['修剪', '片段'], group: 'works', subgroup: 'output',
  },
  {
    id: 'movie', view: 'movie', label: '影片剪辑', icon: 'movie',
    description: '在时间线上组装片段与音频（DavAi Movie）。',
    aliases: ['时间线', '剪辑'], group: 'works', subgroup: 'output',
  },
  {
    id: 'settings', view: 'settings', label: '设置', icon: 'settings',
    description: '连接 ComfyUI、配置模型、排查环境问题。',
    aliases: ['引擎', '模型'], group: 'settings', subgroup: 'output',
  },
]

const groupLabels: Record<WorkspaceGroupId, string> = {
  create: '创作',
  assets: '素材',
  works: '作品',
  settings: '设置',
}

const subgroupLabels: Record<WorkspaceSubgroupId, string> = {
  prepare: '准备',
  video: '视频',
  image: '图片',
  music: '音乐',
  asset: '',
  output: '',
}

export const workspaceGroupLabel = (id: WorkspaceGroupId): string => groupLabels[id]
export const workspaceSubgroupLabel = (id: WorkspaceSubgroupId): string => subgroupLabels[id]

/** The sidebar order: groups in reading order, subgroups in reading order. */
export const workspaceGroups: WorkspaceGroup[] = (Object.keys(groupLabels) as WorkspaceGroupId[])
  .map(groupId => {
    const items = workspaceCatalog.filter(item => item.group === groupId)
    const subgroupIds = [...new Set(items.map(item => item.subgroup))]
    return {
      id: groupId,
      label: groupLabels[groupId],
      subgroups: subgroupIds.map(subgroupId => ({
        id: subgroupId,
        label: subgroupLabels[subgroupId],
        items: items.filter(item => item.subgroup === subgroupId),
      })),
    }
  })
  .filter(group => group.subgroups.some(subgroup => subgroup.items.length))
