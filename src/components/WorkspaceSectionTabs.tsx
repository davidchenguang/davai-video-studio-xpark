export type WorkspaceSectionTab<Id extends string> = { id: Id; label: string; description?: string }

/**
 * A section strip with one name per section. `label` is the stage it belongs
 * to (来源 / 创作 / 设置), `description` is the section's own name and is what
 * the tab shows — the stage stays quiet above it.
 */
export function WorkspaceSectionTabs<Id extends string>({ tabs, active, onChange, label }: {
  tabs: readonly WorkspaceSectionTab<Id>[]
  active: Id
  onChange(id: Id): void
  label: string
}) {
  return <nav className="workspace-section-tabs" aria-label={label}>
    {tabs.map(tab => <button key={tab.id} type="button" className={active === tab.id ? 'active' : ''} aria-current={active === tab.id ? 'page' : undefined} onClick={() => onChange(tab.id)} title={tab.description ?? tab.label}>
      {tab.description ? <span className="tab-stage">{tab.label}</span> : null}
      <strong className="tab-name">{tab.description ?? tab.label}</strong>
    </button>)}
  </nav>
}
