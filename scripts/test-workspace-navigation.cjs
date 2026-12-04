const assert = require('node:assert/strict')
const { load } = require('./test-ts-loader.cjs')
const { workspaceDestinations, findWorkspaces, workspaceLabel, workspaceNameIn, workspaceProjectScope, workspaceStorageKey, workspaceProjectLabel } = load('src/lib/workspaceNavigation.ts')
const { workspaceCatalog, workspaceGroups } = load('src/lib/workspaceCatalog.ts')
const { writeLocalJson } = load('src/lib/localPersistence.ts')

// Every view the product offers must be in the catalog, and every catalog
// entry must point at a real view. The two music workspaces share one view.
const allViews = ['create', 'continue', 'scratchpad', 'ltx25', 'ltxripple', 'photoedit', 'music', 'zimage', 'h3image', 'referenceprep', 'characters', 'hair', 'wardrobes', 'accessories', 'locations', 'queue', 'library', 'clipmaster', 'movie', 'settings']
assert.deepEqual([...new Set(workspaceCatalog.map(item => item.view))].sort(), [...allViews].sort(), 'the catalog must cover every workspace exactly once')

// One name per workspace: labels are unique, ids are unique.
assert.equal(new Set(workspaceCatalog.map(item => item.label)).size, workspaceCatalog.length, 'workspace labels must be unique')
assert.equal(new Set(workspaceCatalog.map(item => item.id)).size, workspaceCatalog.length, 'workspace ids must be unique')

// The navigation is grouped by what the user produces, not by engine.
const groupSizes = Object.fromEntries(workspaceGroups.map(group => [group.id, group.subgroups.flatMap(subgroup => subgroup.items).length]))
assert.deepEqual(groupSizes, { create: 10, assets: 6, works: 4, settings: 1 })
assert.deepEqual([...workspaceGroups.find(group => group.id === 'create').subgroups.map(subgroup => subgroup.label)], ['准备', '视频', '图片', '音乐'])

// The engine is secondary information, never the grouping key.
assert.equal(workspaceLabel('music', 'acestep'), 'ACE-Step')
assert.equal(workspaceLabel('music', 'music3'), 'Music 3')
assert.equal(workspaceLabel('zimage'), 'Z-Image')
assert.equal(workspaceLabel('continue'), '续接视频')
assert.equal(workspaceCatalog.find(item => item.id === 'continue').engineLabel, 'H3')
assert.equal(workspaceCatalog.filter(item => item.engineLabel).length, 3, 'only the workspaces whose name hides the engine carry an engine hint')

// A Chinese sentence must not touch a Latin name.
assert.equal(workspaceNameIn('Z-Image'), ' Z-Image ')
assert.equal(workspaceNameIn('H3 视频'), ' H3 视频')
assert.equal(workspaceNameIn('影片剪辑'), '影片剪辑')

for (const destination of workspaceDestinations) {
  const result = findWorkspaces(`  ${destination.label.toUpperCase()}  `)[0]
  assert.equal(result.view, destination.view, `${destination.label} must rank ahead of incidental description matches`)
  assert.equal(result.engine, destination.engine)
}
assert.equal(findWorkspaces('生成图片')[0].view, 'zimage')
assert.equal(findWorkspaces('H3-Image')[0].view, 'h3image')
assert.equal(findWorkspaces('修剪')[0].view, 'clipmaster')
assert.equal(findWorkspaces('no-such-workspace').length, 0)
assert.equal(findWorkspaces('').length, 21)
assert.equal(findWorkspaces('ripple')[0].view, 'ltxripple')
assert.equal(findWorkspaces('图片编辑')[0].view, 'photoedit')
assert.equal(findWorkspaces('节拍')[0].view, 'continue')
assert.equal(findWorkspaces('媒体库')[0].view, 'library')
assert.equal(findWorkspaces('抠图')[0].view, 'referenceprep')
assert.equal(findWorkspaces('场景')[0].view, 'locations')
assert.equal(workspaceStorageKey('ltxripple'), 'ltx-ripple.workspace.v1')
assert.equal(workspaceStorageKey('h3image'), 'minimax.h3image-workspace')
assert.equal(workspaceProjectScope('h3image'), 'h3image', 'The H3-Image workspace saves and reloads as its own project scope')
assert.equal(workspaceProjectScope('music', 'acestep'), 'music', 'Preserve legacy ACE-Step project scope')
assert.equal(workspaceProjectScope('music', 'music3'), 'music3')
assert.equal(workspaceProjectScope('settings'), null)
assert.equal(workspaceStorageKey('music'), 'acestep.workspace')
assert.equal(workspaceStorageKey('music3'), 'minimax.music3-workspace')
assert.notEqual(workspaceProjectLabel('music'), workspaceProjectLabel('music3'))

const saved = new Map([['project', '{"prompt":"original"}']])
const storage = { setItem: (key, value) => saved.set(key, value) }
assert.equal(writeLocalJson('project', { prompt: 'new' }, { setItem() { throw new Error('Quota exceeded') } }), false)
assert.equal(saved.get('project'), '{"prompt":"original"}', 'Failed writes preserve the last saved snapshot')
assert.equal(writeLocalJson('project', { prompt: 'recovered' }, storage), true)
assert.equal(JSON.parse(saved.get('project')).prompt, 'recovered')
const circular = {}; circular.self = circular
assert.equal(writeLocalJson('project', circular, storage), false)
assert.equal(JSON.parse(saved.get('project')).prompt, 'recovered', 'Serialization failure must not overwrite existing data')
console.log('PASS: one workspace catalog, output-type grouping, search ranking, separate music snapshots, failed-write preservation and recovery')
