import { useEffect, useRef } from 'react'
import { Film, Menu, PanelLeftClose, Settings } from 'lucide-react'
import type { View } from '../types'
import { workspaceGroups, type MusicEngine } from '../lib/workspaceCatalog'
import { workspaceIcon } from './workspaceIcons'

interface WorkspaceSidebarProps {
  view: View
  musicEngine: MusicEngine
  open: boolean
  pendingCount: number
  onToggle(): void
  onClose(): void
  onBrowse(): void
  onNavigate(view: View, engine?: MusicEngine): void
  onVideo(): void
}

export function WorkspaceSidebar(props: WorkspaceSidebarProps) {
  const groups = workspaceGroups.filter(group => group.id !== 'settings')
  const activeItem = useRef<HTMLButtonElement>(null)
  // The navigation is taller than the rail; keep the workspace you are in
  // visible when it changes from somewhere else in the product. Line it up with
  // the top of the rail instead of scrolling the minimum amount — "nearest"
  // leaves the row above cut in half at the top edge.
  useEffect(() => {
    const item = activeItem.current
    const rail = item?.closest('.sidebar-nav') as HTMLElement | null
    if (!item || !rail) return
    const railRect = rail.getBoundingClientRect()
    const itemRect = item.getBoundingClientRect()
    if (itemRect.top >= railRect.top && itemRect.bottom <= railRect.bottom) return
    rail.scrollTop += itemRect.top - railRect.top
  }, [props.view, props.musicEngine])
  return <>
    {props.open && <button className="mobile-sidebar-backdrop" aria-label="关闭工作区菜单" onClick={props.onClose} />}
    <aside className="sidebar" aria-label="工作区侧边栏" onClick={event => { if (window.innerWidth <= 680 && (event.target as HTMLElement).closest('.nav-button')) props.onClose() }}>
      <div className="sidebar-brand"><span className="brand-mark" aria-hidden="true"><Film size={18} /></span><span className="sidebar-brand-text"><strong>DavAi Video Studio</strong><small>工作区</small></span><button className="icon-button sidebar-toggle" onClick={props.onToggle} aria-label={props.open ? '收起侧边栏' : '展开侧边栏'}><PanelLeftClose size={18} /></button></div>
      <button className="sidebar-browse" type="button" data-workspace-trigger onClick={props.onBrowse} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="浏览全部工作区（Ctrl+K）"><Menu size={16} /><span>浏览工作区</span></button>
      <nav className="sidebar-nav" aria-label="主导航">{groups.map(group => <div className="nav-group" key={group.id}>
        <span className="nav-section-label">{group.label}</span>
        {group.subgroups.map(subgroup => <div className="nav-subgroup" key={subgroup.id}>
          {subgroup.label ? <span className="nav-subgroup-label">{subgroup.label}</span> : null}
          {subgroup.items.map(item => {
            const Icon = workspaceIcon(item.icon)
            const active = props.view === item.view && (!item.engine || item.engine === props.musicEngine)
            const count = item.view === 'queue' ? props.pendingCount : 0
            const spoken = item.engineLabel ? `${item.label}（${item.engineLabel}）` : item.label
            return <button type="button" key={item.id} ref={active ? activeItem : undefined} className={`nav-button ${active ? 'active' : ''}`} data-item-type={item.tone} title={spoken} aria-current={active ? 'page' : undefined} aria-label={spoken} onClick={() => item.view === 'create' ? props.onVideo() : props.onNavigate(item.view, item.engine)}><Icon size={18} /><span>{item.label}</span>{item.engineLabel ? <em className="nav-engine">{item.engineLabel}</em> : null}{count ? <em className="nav-count">{count}</em> : null}</button>
          })}
        </div>)}
      </div>)}</nav>
      <div className="sidebar-spacer" />
      {/* 引擎连接与模型状态统一收敛在顶栏右侧的 video-pipeline-state 单点上
          （2026-12-03 状态收敛：侧栏状态卡与顶栏 chip 曾双处重复，「当前工作区」
          副标题与侧栏高亮行、顶栏标签三重冗余）。这里只留导航。 */}
      <div className="sidebar-status">
        <button type="button" className={`nav-button ${props.view === 'settings' ? 'active' : ''}`} title="设置" aria-current={props.view === 'settings' ? 'page' : undefined} onClick={() => props.onNavigate('settings')}><Settings size={18} /><span>设置</span></button>
      </div>
    </aside>
  </>
}
