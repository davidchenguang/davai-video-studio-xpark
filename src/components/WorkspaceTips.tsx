import { useEffect } from 'react'
import { HardDrive, HelpCircle, X } from 'lucide-react'
import type { View } from '../types'
import type { MusicEngine } from '../lib/workspaceCatalog'
import { setupGuide, workspaceTipsFor } from '../lib/workspaceTips'

export function WorkspaceTips({ view, engine, onClose }: { view: View; engine?: MusicEngine; onClose(): void }) {
  const content = workspaceTipsFor(view, engine)
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  return <div className="tips-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="tips-modal" role="dialog" aria-modal="true" aria-labelledby="tips-modal-title"><header><div><span className="tips-modal-icon"><HelpCircle size={18} /></span><span><small>工作区提示</small><strong id="tips-modal-title">{content.title}</strong><p>{content.description}</p></span></div><button className="icon-button" onClick={onClose} aria-label="关闭工作区提示"><X size={18} /></button></header><div className="tips-modal-body">{content.tips.map(([title, text], index) => <article key={title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{title}</strong><p>{text}</p></div></article>)}<section className="tips-setup-guide" aria-labelledby="tips-setup-guide-title"><header><span><HardDrive size={15} /></span><div><small>完整本地安装清单</small><strong id="tips-setup-guide-title">模型、节点与可选工具</strong><p>按需勾选要使用的功能。所有内容都保留在你的本机。</p></div></header>{setupGuide.map(([title, text], index) => <article key={title}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{title}</strong><p>{text}</p></div></article>)}</section></div><footer><span><HelpCircle size={14} />提示会跟随当前查看的工作区更新。</span><button className="secondary-button" onClick={onClose}>完成</button></footer></section></div>
}

