// The settings page's engine health: what the H3 引擎 section needs from the
// same health the workspaces already compute.
//
// Two things meet here that usually do not: the health of an engine and the
// default-engine choice. The warning speaks only for the states that would
// break a new workspace's first render (offline, models-missing) and never
// names a healthy or busy engine — busy still renders, it only queues.

import { ENGINE_HEALTH_LABELS, type EngineHealth } from '../lib/engine/engineHealth'

/** What one engine row shows: the badge beside its address, and the one line
 *  under it. The badge is the label; the line is the sentence that says why —
 *  it must not open by repeating the label. */
export type EngineRowBadge = { className: string; label: string; detail: string }

export function engineRowBadge(health: EngineHealth | undefined): EngineRowBadge {
  if (!health) return { className: 'engine-health engine-health-unknown', label: '尚未检查', detail: '尚未检查。' }
  return {
    className: `engine-health engine-health-${health.state}`,
    label: ENGINE_HEALTH_LABELS[health.state],
    detail: health.detail,
  }
}

/** The one place the health and the default choice meet: what the default
 *  engine's state costs a workspace that has never run yet. */
export function defaultEngineHealthWarning(health: EngineHealth | undefined): string {
  if (!health) return ''
  if (health.state === 'offline') return '当前默认引擎离线，新工作区首次生成会提示引擎不可用。'
  if (health.state === 'models-missing') return `当前默认引擎缺少模型文件：${health.missing.join('、') || '未知文件'}。新工作区首次生成会失败。`
  return ''
}

/** The section's one summary: the worst news any engine has. An engine that
 *  has not answered yet is not a failure, so it does not demote the section. */
export function enginesOverallState(states: Array<EngineHealth['state'] | undefined>): 'ready' | 'busy' | 'models-missing' | 'offline' | 'unchecked' {
  if (states.some((state) => state === 'offline')) return 'offline'
  if (states.some((state) => state === 'models-missing')) return 'models-missing'
  if (states.some((state) => state === 'busy')) return 'busy'
  if (states.length && states.every((state) => state === 'ready')) return 'ready'
  return 'unchecked'
}

export const ENGINES_OVERALL_LABELS: Record<ReturnType<typeof enginesOverallState>, string> = {
  ready: '就绪',
  busy: '有引擎正忙',
  'models-missing': '模型缺失',
  offline: '有引擎离线',
  unchecked: '未检查',
}
